//! Uploads and downloads through the core's transfer engine (S3UB-10). The
//! commands only queue work and return at once; the engine reports what
//! happens with the events below, which the frontend listens to.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use s3ubject_core::{
    unique_path, BatchId, BatchMeta, BatchSnapshot, Direction, EngineConfig, Error, ErrorKind,
    FolderSummary, ProgressInfo, TransferEngine, TransferInfo, TransferItem, TransferListener,
};
use serde::{Deserialize, Serialize};
use specta::Type;
use tauri::{AppHandle, State};
use tauri_specta::Event;

use crate::clients::ClientCache;
use crate::commands::ConnectionRef;

/// A batch was queued, with all its files.
#[derive(Debug, Clone, Serialize, Type, Event)]
pub struct TransferBatchAdded(pub BatchSnapshot);

/// One file started, finished, failed or was cancelled or queued again.
#[derive(Debug, Clone, Serialize, Type, Event)]
pub struct TransferChanged(pub TransferInfo);

/// A few times a second while anything runs: each running file.
#[derive(Debug, Clone, Serialize, Type, Event)]
pub struct TransfersProgress(pub Vec<ProgressInfo>);

/// Batches the engine no longer keeps.
#[derive(Debug, Clone, Serialize, Type, Event)]
pub struct TransfersRemoved(pub Vec<BatchId>);

struct Emitter(AppHandle);

impl TransferListener for Emitter {
    fn batch_added(&self, batch: &BatchSnapshot) {
        let _ = TransferBatchAdded(batch.clone()).emit(&self.0);
    }
    fn changed(&self, transfer: &TransferInfo) {
        let _ = TransferChanged(transfer.clone()).emit(&self.0);
    }
    fn progress(&self, running: &[ProgressInfo]) {
        let _ = TransfersProgress(running.to_vec()).emit(&self.0);
    }
    fn removed(&self, batches: &[BatchId]) {
        let _ = TransfersRemoved(batches.to_vec()).emit(&self.0);
    }
}

pub fn engine(app: AppHandle) -> TransferEngine {
    TransferEngine::new(EngineConfig::default(), Arc::new(Emitter(app)))
}

/// Something picked or dropped for upload.
#[derive(Debug, Deserialize, Type)]
#[serde(tag = "type")]
pub enum UploadSource {
    File {
        path: String,
        key: String,
    },
    /// Uploaded under `key_prefix` + the folder's name.
    Folder {
        path: String,
        key_prefix: String,
        skip_hidden: bool,
        replace_existing: bool,
    },
}

/// Something picked for download.
#[derive(Debug, Deserialize, Type)]
#[serde(tag = "type")]
pub enum DownloadSource {
    /// Saved at `dest`. With `unique`, a number is added to the name when
    /// a file is already there; without, it is replaced (the save dialog
    /// has asked).
    File {
        key: String,
        size: u64,
        dest: String,
        unique: bool,
    },
    /// Everything under `prefix`, in a new folder in `dest_dir`.
    Folder { prefix: String, dest_dir: String },
}

/// Queues uploads to `bucket`. `prefix` is the folder they go to, for the
/// panel; each source names its own keys.
#[tauri::command]
pub async fn start_upload(
    clients: State<'_, ClientCache>,
    engine: State<'_, TransferEngine>,
    connection: ConnectionRef,
    bucket: String,
    prefix: String,
    label: String,
    sources: Vec<UploadSource>,
) -> Result<BatchSnapshot, Error> {
    let conn = clients.get(&connection.id, connection.settings()).await?;
    let mut items = Vec::new();
    for source in sources {
        match source {
            UploadSource::File { path, key } => {
                let path = PathBuf::from(path);
                items.push(match tokio::fs::metadata(&path).await {
                    Ok(meta) if meta.is_file() => TransferItem::Upload {
                        path,
                        key,
                        size: meta.len(),
                    },
                    Ok(_) => refused(
                        key,
                        Error::new(
                            ErrorKind::LocalFile,
                            format!("{} is not a file", path.display()),
                        ),
                    ),
                    Err(e) => refused(key, Error::local(&path, e)),
                });
            }
            UploadSource::Folder {
                path,
                key_prefix,
                skip_hidden,
                replace_existing,
            } => {
                items.extend(
                    conn.plan_folder_upload(
                        &bucket,
                        Path::new(&path),
                        &key_prefix,
                        skip_hidden,
                        replace_existing,
                    )
                    .await?,
                );
            }
        }
    }
    let meta = BatchMeta {
        direction: Direction::Upload,
        connection_id: connection.id,
        bucket,
        label,
        prefix,
        local_root: String::new(),
    };
    Ok(engine.enqueue(conn, meta, items))
}

fn refused(key: String, error: Error) -> TransferItem {
    TransferItem::Refused { key, error }
}

/// What uploading a local folder would do: its files, their size, and how
/// many already exist in the bucket.
#[tauri::command]
pub async fn inspect_folder(
    clients: State<'_, ClientCache>,
    connection: ConnectionRef,
    bucket: String,
    key_prefix: String,
    path: String,
    skip_hidden: bool,
) -> Result<FolderSummary, Error> {
    clients
        .get(&connection.id, connection.settings())
        .await?
        .inspect_folder(&bucket, Path::new(&path), &key_prefix, skip_hidden)
        .await
}

#[tauri::command]
pub async fn start_download(
    clients: State<'_, ClientCache>,
    engine: State<'_, TransferEngine>,
    connection: ConnectionRef,
    bucket: String,
    prefix: String,
    label: String,
    sources: Vec<DownloadSource>,
) -> Result<BatchSnapshot, Error> {
    let conn = clients.get(&connection.id, connection.settings()).await?;
    let mut items = Vec::new();
    let mut local_root = None;
    let several = sources.len() > 1;
    for source in sources {
        match source {
            DownloadSource::File {
                key,
                size,
                dest,
                unique,
            } => {
                let dest = PathBuf::from(dest);
                let dest = if unique {
                    unique_path(&dest, true)
                } else {
                    dest
                };
                local_root.get_or_insert_with(|| dest.clone());
                items.push(TransferItem::Download { key, dest, size });
            }
            DownloadSource::Folder { prefix, dest_dir } => {
                let (root, found) = conn
                    .plan_prefix_download(&bucket, &prefix, Path::new(&dest_dir))
                    .await?;
                local_root.get_or_insert(root);
                items.extend(found);
            }
        }
    }
    // Several picks: the folder they were saved in.
    let mut local_root = local_root.unwrap_or_default();
    if several {
        if let Some(parent) = local_root.parent() {
            local_root = parent.to_path_buf();
        }
    }
    let meta = BatchMeta {
        direction: Direction::Download,
        connection_id: connection.id,
        bucket,
        label,
        prefix,
        local_root: local_root.display().to_string(),
    };
    Ok(engine.enqueue(conn, meta, items))
}

#[tauri::command]
pub fn cancel_transfer(engine: State<'_, TransferEngine>, batch: BatchId) {
    engine.cancel(batch);
}

#[tauri::command]
pub async fn retry_transfer(
    engine: State<'_, TransferEngine>,
    batch: BatchId,
) -> Result<(), Error> {
    engine.retry(batch);
    Ok(())
}

/// Removes a finished batch from the list. False while it still runs.
#[tauri::command]
pub fn dismiss_transfer(engine: State<'_, TransferEngine>, batch: BatchId) -> bool {
    engine.dismiss(batch)
}

/// Removes every batch whose files are all done.
#[tauri::command]
pub fn clear_transfers(engine: State<'_, TransferEngine>) -> Vec<BatchId> {
    engine.clear_finished()
}

/// Every batch, for a window that was reloaded.
#[tauri::command]
pub fn list_transfers(engine: State<'_, TransferEngine>) -> Vec<BatchSnapshot> {
    engine.snapshot()
}

/// How many transfers run at once (1–8).
#[tauri::command]
pub async fn set_transfer_concurrency(
    engine: State<'_, TransferEngine>,
    concurrency: u32,
) -> Result<(), Error> {
    engine.set_concurrency(concurrency as usize);
    Ok(())
}
