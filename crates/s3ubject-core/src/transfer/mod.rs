//! The transfer engine: a queue of uploads and downloads that runs a few
//! at a time, reports progress, and can be cancelled and retried.
//!
//! Work is added in batches (one press of "Upload", one folder, one
//! download). Each file in a batch is a transfer of its own, with its own
//! state; cancel and retry act on a whole batch. The engine tells a
//! [`TransferListener`] what changes and, a few times a second while
//! anything runs, how far each running transfer has come.
//!
//! Must be used from inside a Tokio runtime: transfers run on tasks of
//! their own.

mod download;
mod folder;
mod progress;
mod retry;
mod upload;

pub use folder::{is_hidden, safe_join, unique_path, FolderSummary};
pub(crate) use upload::content_type;

use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use serde::Serialize;
use tokio::sync::Semaphore;
use tokio_util::sync::CancellationToken;

use crate::{Connection, Error, ErrorKind, Result};
use progress::Speed;

pub type TransferId = u64;
pub type BatchId = u64;

/// How the engine works. The defaults suit a desktop app; tests make
/// the thresholds and waits small.
#[derive(Debug, Clone)]
pub struct EngineConfig {
    /// Transfers running at once; the rest wait in the queue.
    pub concurrency: usize,
    /// Files at least this large are sent in parts.
    pub multipart_threshold: u64,
    /// The smallest part (S3 allows no less than 5 MiB but for the last).
    pub min_part_size: u64,
    /// Parts of one file sent at once.
    pub part_concurrency: usize,
    /// Tries per request before a transient error is given up on.
    pub max_attempts: u32,
    pub base_backoff: Duration,
    pub max_backoff: Duration,
    /// How often progress is reported.
    pub tick: Duration,
}

impl Default for EngineConfig {
    fn default() -> Self {
        EngineConfig {
            concurrency: 3,
            multipart_threshold: 64 * 1024 * 1024,
            min_part_size: 8 * 1024 * 1024,
            part_concurrency: 4,
            max_attempts: 5,
            base_backoff: Duration::from_secs(1),
            max_backoff: Duration::from_secs(30),
            tick: Duration::from_millis(250),
        }
    }
}

/// The most transfers that may run at once.
pub const MAX_CONCURRENCY: usize = 8;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum Direction {
    Upload,
    Download,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum TransferState {
    Queued,
    Running,
    Done,
    Failed,
    Cancelled,
}

impl TransferState {
    pub fn is_finished(self) -> bool {
        matches!(
            self,
            TransferState::Done | TransferState::Failed | TransferState::Cancelled
        )
    }
}

/// One file of a batch.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct TransferInfo {
    pub id: TransferId,
    pub batch: BatchId,
    pub key: String,
    /// The local file: read for an upload, written for a download. Empty
    /// for a folder marker or a refused download.
    pub local_path: String,
    pub state: TransferState,
    pub bytes_done: u64,
    pub bytes_total: u64,
    pub error: Option<Error>,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BatchInfo {
    pub id: BatchId,
    pub direction: Direction,
    /// The caller's name for the connection (the engine does not use it).
    pub connection_id: String,
    pub bucket: String,
    /// What the user picked: a file name, a folder name, "3 files".
    pub label: String,
    /// The folder in the bucket that uploads go to or downloads come from.
    pub prefix: String,
    /// The local folder or file a download is saved to; empty for uploads.
    pub local_root: String,
}

#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BatchSnapshot {
    pub batch: BatchInfo,
    pub files: Vec<TransferInfo>,
}

/// How far a running transfer has come.
#[derive(Debug, Clone, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ProgressInfo {
    pub id: TransferId,
    pub batch: BatchId,
    pub bytes_done: u64,
    pub bytes_per_second: u64,
    /// `None` while nothing is moving.
    pub eta_seconds: Option<u64>,
}

/// What a batch is, as the caller describes it.
#[derive(Debug, Clone)]
pub struct BatchMeta {
    pub direction: Direction,
    pub connection_id: String,
    pub bucket: String,
    pub label: String,
    pub prefix: String,
    pub local_root: String,
}

/// One piece of work in a batch.
#[derive(Debug, Clone)]
pub enum TransferItem {
    Upload {
        path: PathBuf,
        key: String,
        size: u64,
    },
    /// A folder marker (`key` ends in `/`), for an empty folder.
    Folder { key: String },
    Download {
        key: String,
        dest: PathBuf,
        size: u64,
    },
    /// Listed as failed and never run, e.g. a key that is not safe to
    /// save locally.
    Refused { key: String, error: Error },
}

impl TransferItem {
    fn key(&self) -> &str {
        match self {
            TransferItem::Upload { key, .. }
            | TransferItem::Folder { key }
            | TransferItem::Download { key, .. }
            | TransferItem::Refused { key, .. } => key,
        }
    }

    fn size(&self) -> u64 {
        match self {
            TransferItem::Upload { size, .. } | TransferItem::Download { size, .. } => *size,
            _ => 0,
        }
    }

    fn local_path(&self) -> String {
        match self {
            TransferItem::Upload { path, .. } => path.display().to_string(),
            TransferItem::Download { dest, .. } => dest.display().to_string(),
            _ => String::new(),
        }
    }
}

/// Told about every change. Called from the engine's tasks: keep it quick.
pub trait TransferListener: Send + Sync + 'static {
    fn batch_added(&self, batch: &BatchSnapshot);
    fn changed(&self, transfer: &TransferInfo);
    fn progress(&self, running: &[ProgressInfo]);
    fn removed(&self, batches: &[BatchId]);
}

pub struct TransferEngine {
    inner: Arc<Inner>,
}

struct Inner {
    config: Arc<EngineConfig>,
    listener: Arc<dyn TransferListener>,
    state: Mutex<State>,
    slots: Arc<Semaphore>,
    limit: Mutex<usize>,
    ids: AtomicU64,
    ticking: AtomicBool,
}

#[derive(Default)]
struct State {
    batches: BTreeMap<BatchId, Batch>,
    entries: HashMap<TransferId, Entry>,
}

struct Batch {
    info: BatchInfo,
    conn: Connection,
    token: CancellationToken,
    files: Vec<TransferId>,
}

struct Entry {
    info: TransferInfo,
    item: TransferItem,
    token: CancellationToken,
    counter: Arc<AtomicU64>,
    speed: Speed,
}

impl TransferEngine {
    pub fn new(config: EngineConfig, listener: Arc<dyn TransferListener>) -> Self {
        let limit = config.concurrency.clamp(1, MAX_CONCURRENCY);
        TransferEngine {
            inner: Arc::new(Inner {
                config: Arc::new(config),
                listener,
                state: Mutex::new(State::default()),
                slots: Arc::new(Semaphore::new(limit)),
                limit: Mutex::new(limit),
                ids: AtomicU64::new(1),
                ticking: AtomicBool::new(false),
            }),
        }
    }

    /// Queues a batch and starts what the concurrency limit allows.
    pub fn enqueue(
        &self,
        conn: Connection,
        meta: BatchMeta,
        items: Vec<TransferItem>,
    ) -> BatchSnapshot {
        let inner = &self.inner;
        let id = inner.next_id();
        let token = CancellationToken::new();
        let mut files = Vec::with_capacity(items.len());
        let mut start = Vec::new();
        let mut state = inner.lock();
        for item in items {
            let file = inner.next_id();
            let (status, error) = match &item {
                TransferItem::Refused { error, .. } => (TransferState::Failed, Some(error.clone())),
                _ => {
                    start.push(file);
                    (TransferState::Queued, None)
                }
            };
            let info = TransferInfo {
                id: file,
                batch: id,
                key: item.key().to_owned(),
                local_path: item.local_path(),
                state: status,
                bytes_done: 0,
                bytes_total: item.size(),
                error,
            };
            files.push(info.clone());
            state.entries.insert(
                file,
                Entry {
                    info,
                    item,
                    token: token.child_token(),
                    counter: Arc::new(AtomicU64::new(0)),
                    speed: Speed::default(),
                },
            );
        }
        let info = BatchInfo {
            id,
            direction: meta.direction,
            connection_id: meta.connection_id,
            bucket: meta.bucket,
            label: meta.label,
            prefix: meta.prefix,
            local_root: meta.local_root,
        };
        state.batches.insert(
            id,
            Batch {
                info: info.clone(),
                conn,
                token,
                files: files.iter().map(|f| f.id).collect(),
            },
        );
        drop(state);

        let snapshot = BatchSnapshot { batch: info, files };
        inner.listener.batch_added(&snapshot);
        for file in start {
            inner.spawn(file);
        }
        snapshot
    }

    /// Stops a batch: queued files never start, running ones stop and
    /// clean up after themselves.
    pub fn cancel(&self, batch: BatchId) {
        if let Some(b) = self.inner.lock().batches.get(&batch) {
            b.token.cancel();
        }
    }

    pub fn cancel_all(&self) {
        for b in self.inner.lock().batches.values() {
            b.token.cancel();
        }
    }

    /// Queues the failed and cancelled files of a batch again.
    pub fn retry(&self, batch: BatchId) {
        let inner = &self.inner;
        let mut again = Vec::new();
        {
            let mut guard = inner.lock();
            let state = &mut *guard;
            let Some(b) = state.batches.get_mut(&batch) else {
                return;
            };
            if b.token.is_cancelled() {
                b.token = CancellationToken::new();
            }
            for id in &b.files {
                let Some(entry) = state.entries.get_mut(id) else {
                    continue;
                };
                let retryable = matches!(
                    entry.info.state,
                    TransferState::Failed | TransferState::Cancelled
                ) && !matches!(entry.item, TransferItem::Refused { .. });
                if !retryable {
                    continue;
                }
                entry.token = b.token.child_token();
                entry.counter.store(0, Ordering::Relaxed);
                entry.speed = Speed::default();
                entry.info.state = TransferState::Queued;
                entry.info.bytes_done = 0;
                entry.info.error = None;
                again.push(entry.info.clone());
            }
        }
        for info in again {
            inner.listener.changed(&info);
            inner.spawn(info.id);
        }
    }

    /// Forgets a batch once nothing in it is queued or running.
    pub fn dismiss(&self, batch: BatchId) -> bool {
        let removed = {
            let mut state = self.inner.lock();
            let idle = state
                .batches
                .get(&batch)
                .is_some_and(|b| b.files.iter().all(|f| state.finished(*f)));
            if idle {
                state.remove(batch);
            }
            idle
        };
        if removed {
            self.inner.listener.removed(&[batch]);
        }
        removed
    }

    /// Forgets every batch whose files are all done.
    pub fn clear_finished(&self) -> Vec<BatchId> {
        let removed: Vec<BatchId> = {
            let mut state = self.inner.lock();
            let done: Vec<BatchId> = state
                .batches
                .values()
                .filter(|b| {
                    b.files.iter().all(|f| {
                        state
                            .entries
                            .get(f)
                            .is_none_or(|e| e.info.state == TransferState::Done)
                    })
                })
                .map(|b| b.info.id)
                .collect();
            for id in &done {
                state.remove(*id);
            }
            done
        };
        if !removed.is_empty() {
            self.inner.listener.removed(&removed);
        }
        removed
    }

    /// Every batch the engine knows of, oldest first.
    pub fn snapshot(&self) -> Vec<BatchSnapshot> {
        let state = self.inner.lock();
        state
            .batches
            .values()
            .map(|b| BatchSnapshot {
                batch: b.info.clone(),
                files: b
                    .files
                    .iter()
                    .filter_map(|f| state.entries.get(f))
                    .map(|e| {
                        let mut info = e.info.clone();
                        if info.state == TransferState::Running {
                            info.bytes_done = e.counter.load(Ordering::Relaxed);
                        }
                        info
                    })
                    .collect(),
            })
            .collect()
    }

    /// How many transfers may run at once, from 1 to [`MAX_CONCURRENCY`].
    /// A lower limit takes effect as running transfers finish.
    pub fn set_concurrency(&self, n: usize) {
        let n = n.clamp(1, MAX_CONCURRENCY);
        let mut limit = self.inner.limit.lock().unwrap_or_else(|e| e.into_inner());
        if n > *limit {
            self.inner.slots.add_permits(n - *limit);
        } else if n < *limit {
            let fewer = (*limit - n) as u32;
            let slots = self.inner.slots.clone();
            tokio::spawn(async move {
                if let Ok(taken) = slots.acquire_many_owned(fewer).await {
                    taken.forget();
                }
            });
        }
        *limit = n;
    }

    pub fn concurrency(&self) -> usize {
        *self.inner.limit.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// Whether anything is queued or running.
    pub fn is_busy(&self) -> bool {
        let state = self.inner.lock();
        state.entries.values().any(|e| !e.info.state.is_finished())
    }

    /// Waits until nothing is queued or running, or `timeout` passes.
    pub async fn wait_idle(&self, timeout: Duration) -> bool {
        let until = Instant::now() + timeout;
        while self.is_busy() {
            if Instant::now() >= until {
                return false;
            }
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
        true
    }
}

impl State {
    fn finished(&self, id: TransferId) -> bool {
        self.entries
            .get(&id)
            .is_none_or(|e| e.info.state.is_finished())
    }

    fn remove(&mut self, batch: BatchId) {
        if let Some(b) = self.batches.remove(&batch) {
            for f in b.files {
                self.entries.remove(&f);
            }
        }
    }
}

/// What a task needs to run one transfer, taken from the state.
struct Job {
    conn: Connection,
    bucket: String,
    item: TransferItem,
    token: CancellationToken,
    counter: Arc<AtomicU64>,
}

impl Inner {
    fn lock(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap_or_else(|e| e.into_inner())
    }

    fn next_id(&self) -> u64 {
        self.ids.fetch_add(1, Ordering::Relaxed)
    }

    fn spawn(self: &Arc<Self>, id: TransferId) {
        let inner = self.clone();
        tokio::spawn(async move { inner.run(id).await });
    }

    fn job(&self, id: TransferId) -> Option<Job> {
        let state = self.lock();
        let entry = state.entries.get(&id)?;
        let batch = state.batches.get(&entry.info.batch)?;
        Some(Job {
            conn: batch.conn.clone(),
            bucket: batch.info.bucket.clone(),
            item: entry.item.clone(),
            token: entry.token.clone(),
            counter: entry.counter.clone(),
        })
    }

    async fn run(self: Arc<Self>, id: TransferId) {
        let Some(job) = self.job(id) else {
            return;
        };
        let slot = tokio::select! {
            biased;
            _ = job.token.cancelled() => {
                self.finish(id, Err(Error::cancelled()));
                return;
            }
            slot = self.slots.clone().acquire_owned() => slot.expect("the semaphore is never closed"),
        };
        if job.token.is_cancelled() {
            self.finish(id, Err(Error::cancelled()));
            return;
        }
        self.set_state(id, TransferState::Running);
        self.ensure_ticker();

        let (config, token, counter) =
            (self.config.clone(), job.token.clone(), job.counter.clone());
        let result = match job.item {
            TransferItem::Upload { path, key, size } => {
                let upload = upload::Upload {
                    conn: job.conn,
                    bucket: job.bucket,
                    key,
                    path,
                    size,
                };
                upload::upload(upload, config, counter, token).await
            }
            TransferItem::Download { key, dest, .. } => {
                let download = download::Download {
                    conn: job.conn,
                    bucket: job.bucket,
                    key,
                    dest,
                };
                download::download(download, config, counter, token).await
            }
            TransferItem::Folder { key } => {
                retry::with_retry(&config, &token, || {
                    job.conn.create_folder(&job.bucket, &key)
                })
                .await
            }
            TransferItem::Refused { error, .. } => Err(error),
        };
        drop(slot);
        self.finish(id, result);
    }

    fn set_state(&self, id: TransferId, state: TransferState) {
        let info = {
            let mut guard = self.lock();
            let Some(entry) = guard.entries.get_mut(&id) else {
                return;
            };
            entry.info.state = state;
            entry.info.clone()
        };
        self.listener.changed(&info);
    }

    fn finish(&self, id: TransferId, result: Result<()>) {
        let info = {
            let mut guard = self.lock();
            let Some(entry) = guard.entries.get_mut(&id) else {
                return;
            };
            match result {
                Ok(()) => {
                    entry.info.state = TransferState::Done;
                    entry.info.bytes_done = entry.info.bytes_total;
                    entry.info.error = None;
                }
                Err(e) => {
                    entry.info.state = if e.kind == ErrorKind::Cancelled {
                        TransferState::Cancelled
                    } else {
                        TransferState::Failed
                    };
                    entry.info.bytes_done = entry.counter.load(Ordering::Relaxed);
                    entry.info.error = Some(e);
                }
            }
            entry.info.clone()
        };
        self.listener.changed(&info);
    }

    /// Reports progress while anything runs. One ticker at a time; it
    /// stops when the last running transfer ends.
    fn ensure_ticker(self: &Arc<Self>) {
        if self.ticking.swap(true, Ordering::SeqCst) {
            return;
        }
        let inner = self.clone();
        tokio::spawn(async move {
            let mut every = tokio::time::interval(inner.config.tick);
            every.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
            loop {
                every.tick().await;
                let running = inner.sample();
                if !running.is_empty() {
                    inner.listener.progress(&running);
                    continue;
                }
                inner.ticking.store(false, Ordering::SeqCst);
                // A transfer may have started between the sample and now.
                if inner.any_running() && !inner.ticking.swap(true, Ordering::SeqCst) {
                    continue;
                }
                break;
            }
        });
    }

    fn any_running(&self) -> bool {
        self.lock()
            .entries
            .values()
            .any(|e| e.info.state == TransferState::Running)
    }

    fn sample(&self) -> Vec<ProgressInfo> {
        let now = Instant::now();
        let mut state = self.lock();
        state
            .entries
            .values_mut()
            .filter(|e| e.info.state == TransferState::Running)
            .map(|e| {
                let done = e.counter.load(Ordering::Relaxed);
                let rate = e.speed.sample(done, now);
                e.info.bytes_done = done;
                ProgressInfo {
                    id: e.info.id,
                    batch: e.info.batch,
                    bytes_done: done,
                    bytes_per_second: rate as u64,
                    eta_seconds: progress::eta_seconds(done, e.info.bytes_total, rate),
                }
            })
            .collect()
    }
}
