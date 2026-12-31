//! Tauri commands: a thin layer over `s3ubject-core`. Each one finds the
//! connection's keys in the keychain, calls the core, and hands the result
//! to the frontend.

use std::path::Path;
use std::time::Duration;

use s3ubject_core::{
    BucketInfo, Connection, Error, Keys, ListObjectsResult, ServerCapacity, Settings, TextPreview,
    UsagePart,
};
use serde::{Deserialize, Serialize};
use specta::Type;

use crate::credentials;

/// A saved connection, as the frontend knows it: no keys. The keys are
/// loaded from the system keychain by `id`.
#[derive(Debug, Deserialize, Type)]
pub struct ConnectionRef {
    pub id: String,
    pub region: String,
    pub endpoint: Option<String>,
}

impl ConnectionRef {
    fn settings(&self) -> Settings {
        Settings::new(&self.region, self.endpoint.as_deref())
    }
}

/// A connection that is being set up and is not saved yet: the keys come
/// straight from the form, only to test them. No `Debug`, so the keys
/// cannot end up in a log.
#[derive(Deserialize, Type)]
pub struct ConnectionDraft {
    pub region: String,
    pub endpoint: Option<String>,
    pub access_key: String,
    pub secret_key: String,
}

/// Client for a saved connection, with its keys read from the keychain.
async fn open(connection: &ConnectionRef) -> Result<Connection, Error> {
    let keys = credentials::load(&connection.id).await?;
    Ok(Connection::new(connection.settings(), keys).await)
}

/// Checks keys that are not saved yet, and returns the buckets they can see.
#[tauri::command]
pub async fn test_connection(draft: ConnectionDraft) -> Result<Vec<BucketInfo>, Error> {
    let settings = Settings::new(&draft.region, draft.endpoint.as_deref());
    let keys = Keys::new(&draft.access_key, &draft.secret_key);
    Connection::new(settings, keys).await.list_buckets().await
}

#[tauri::command]
pub async fn list_buckets(connection: ConnectionRef) -> Result<Vec<BucketInfo>, Error> {
    open(&connection).await?.list_buckets().await
}

#[tauri::command]
pub async fn list_objects(
    connection: ConnectionRef,
    bucket: String,
    prefix: Option<String>,
    continuation_token: Option<String>,
) -> Result<ListObjectsResult, Error> {
    open(&connection)
        .await?
        .list_objects(&bucket, prefix.as_deref(), continuation_token.as_deref())
        .await
}

#[tauri::command]
pub async fn upload_object(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    file_path: String,
) -> Result<String, Error> {
    open(&connection)
        .await?
        .upload_file(&bucket, &key, Path::new(&file_path))
        .await?;
    Ok(format!("Uploaded {key} to {bucket}"))
}

#[tauri::command]
pub async fn delete_object(
    connection: ConnectionRef,
    bucket: String,
    key: String,
) -> Result<(), Error> {
    open(&connection).await?.delete_object(&bucket, &key).await
}

#[tauri::command]
pub async fn create_bucket(connection: ConnectionRef, name: String) -> Result<(), Error> {
    open(&connection).await?.create_bucket(&name).await
}

#[tauri::command]
pub async fn create_folder(
    connection: ConnectionRef,
    bucket: String,
    key: String,
) -> Result<(), Error> {
    open(&connection).await?.create_folder(&bucket, &key).await
}

#[tauri::command]
pub async fn get_presigned_url(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    expires_in_seconds: u64,
) -> Result<String, Error> {
    open(&connection)
        .await?
        .presigned_get_url(&bucket, &key, Duration::from_secs(expires_in_seconds))
        .await
}

/// Counts up to `max_pages` pages (1000 objects each) of a bucket, all
/// folders included, and returns only totals: no object list crosses over.
#[tauri::command]
pub async fn scan_usage(
    connection: ConnectionRef,
    bucket: String,
    continuation_token: Option<String>,
    max_pages: Option<u32>,
) -> Result<UsagePart, Error> {
    open(&connection)
        .await?
        .scan_usage(&bucket, continuation_token, max_pages.unwrap_or(10))
        .await
}

/// Whether each key already exists in the bucket, so an upload can warn
/// before it replaces something. Asks the server instead of trusting the
/// loaded listing, which may be partial or still loading.
#[tauri::command]
pub async fn objects_exist(
    connection: ConnectionRef,
    bucket: String,
    keys: Vec<String>,
) -> Result<Vec<Option<bool>>, Error> {
    Ok(open(&connection).await?.objects_exist(&bucket, &keys).await)
}

/// The start of an object as text, for the preview panel. Read in Rust
/// because a browser fetch of a presigned URL is blocked by CORS on most
/// providers.
#[tauri::command]
pub async fn preview_object_text(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    max_bytes: u64,
) -> Result<TextPreview, Error> {
    open(&connection)
        .await?
        .preview_text(&bucket, &key, max_bytes)
        .await
}

/// A MinIO server's drive space. Never an error: `None` means the server
/// did not say.
#[tauri::command]
pub async fn server_capacity(connection: ConnectionRef) -> Option<ServerCapacity> {
    open(&connection).await.ok()?.server_capacity().await
}

/// A local file picked or dropped for upload.
#[derive(Debug, Serialize, Type)]
pub struct LocalFile {
    /// `None` when the path is missing or unreadable.
    pub size: Option<u64>,
    /// A folder: uploading folders is not supported yet.
    pub dir: bool,
}

/// Sizes of local files, for the upload list.
#[tauri::command]
pub async fn file_sizes(paths: Vec<String>) -> Vec<LocalFile> {
    let mut files = Vec::with_capacity(paths.len());
    for path in paths {
        let meta = tokio::fs::metadata(&path).await.ok();
        files.push(LocalFile {
            size: meta.as_ref().filter(|m| m.is_file()).map(|m| m.len()),
            dir: meta.as_ref().is_some_and(|m| m.is_dir()),
        });
    }
    files
}
