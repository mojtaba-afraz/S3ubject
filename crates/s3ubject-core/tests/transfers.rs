//! The transfer engine against a real S3 server (see `common`). Network
//! trouble is made with a small proxy between the engine and the server
//! that can slow the traffic down or cut a connection once.

use std::net::SocketAddr;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use s3ubject_core::{
    BatchId, BatchMeta, BatchSnapshot, Connection, Direction, EngineConfig, ErrorKind,
    ProgressInfo, TransferEngine, TransferInfo, TransferItem, TransferListener, TransferState,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};

#[macro_use]
mod common;
use common::unique_bucket;

const MIB: u64 = 1024 * 1024;

// ---------------------------------------------------------------- helpers

#[derive(Default)]
struct Recorder {
    changed: Mutex<Vec<TransferInfo>>,
    progress: Mutex<Vec<ProgressInfo>>,
}

impl TransferListener for Recorder {
    fn batch_added(&self, _: &BatchSnapshot) {}
    fn changed(&self, t: &TransferInfo) {
        self.changed.lock().unwrap().push(t.clone());
    }
    fn progress(&self, p: &[ProgressInfo]) {
        self.progress.lock().unwrap().extend_from_slice(p);
    }
    fn removed(&self, _: &[BatchId]) {}
}

fn quick_config() -> EngineConfig {
    EngineConfig {
        multipart_threshold: 10 * MIB,
        min_part_size: 5 * MIB,
        base_backoff: Duration::from_millis(50),
        max_backoff: Duration::from_millis(200),
        tick: Duration::from_millis(20),
        ..EngineConfig::default()
    }
}

fn engine(config: EngineConfig) -> (TransferEngine, Arc<Recorder>) {
    let recorder = Arc::new(Recorder::default());
    (TransferEngine::new(config, recorder.clone()), recorder)
}

fn meta(direction: Direction, bucket: &str) -> BatchMeta {
    BatchMeta {
        direction,
        connection_id: "test".into(),
        bucket: bucket.into(),
        label: "test".into(),
        prefix: String::new(),
        local_root: String::new(),
    }
}

/// Bytes that do not compress and differ from file to file.
fn data(len: u64, seed: u64) -> Vec<u8> {
    let mut x = seed
        .wrapping_mul(6364136223846793005)
        .wrapping_add(1442695040888963407);
    (0..len)
        .map(|_| {
            x = x
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            (x >> 33) as u8
        })
        .collect()
}

fn temp_dir(name: &str) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("s3ubject-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

async fn wait_done(engine: &TransferEngine, batch: BatchId) -> Vec<TransferInfo> {
    wait_done_within(engine, batch, Duration::from_secs(120)).await
}

async fn wait_done_within(
    engine: &TransferEngine,
    batch: BatchId,
    timeout: Duration,
) -> Vec<TransferInfo> {
    let until = Instant::now() + timeout;
    loop {
        let snap = engine.snapshot();
        let files = snap
            .into_iter()
            .find(|b| b.batch.id == batch)
            .expect("the batch is known")
            .files;
        if files.iter().all(|f| f.state.is_finished()) {
            return files;
        }
        assert!(
            Instant::now() < until,
            "batch {batch} still running: {files:?}"
        );
        tokio::time::sleep(Duration::from_millis(20)).await;
    }
}

/// Waits until a running transfer of the batch has moved at least `bytes`.
async fn wait_progress(recorder: &Recorder, batch: BatchId, bytes: u64) {
    let until = Instant::now() + Duration::from_secs(60);
    while !recorder
        .progress
        .lock()
        .unwrap()
        .iter()
        .any(|p| p.batch == batch && p.bytes_done >= bytes)
    {
        assert!(Instant::now() < until, "no progress");
        tokio::time::sleep(Duration::from_millis(10)).await;
    }
}

async fn download_bytes(conn: &Connection, bucket: &str, key: &str) -> Vec<u8> {
    let out = conn
        .client()
        .get_object()
        .bucket(bucket)
        .key(key)
        .send()
        .await
        .unwrap();
    out.body.collect().await.unwrap().into_bytes().to_vec()
}

async fn open_multipart_uploads(conn: &Connection, bucket: &str) -> usize {
    conn.client()
        .list_multipart_uploads()
        .bucket(bucket)
        .send()
        .await
        .unwrap()
        .uploads()
        .len()
}

async fn empty_bucket(conn: &Connection, bucket: &str) {
    if let Ok(objects) = conn.list_all(bucket, "").await {
        for o in objects {
            let _ = conn.delete_object(bucket, &o.key).await;
        }
    }
    if let Ok(list) = conn
        .client()
        .list_multipart_uploads()
        .bucket(bucket)
        .send()
        .await
    {
        for u in list.uploads() {
            let _ = conn
                .client()
                .abort_multipart_upload()
                .bucket(bucket)
                .key(u.key().unwrap_or_default())
                .upload_id(u.upload_id().unwrap_or_default())
                .send()
                .await;
        }
    }
    let _ = conn.client().delete_bucket().bucket(bucket).send().await;
}

/// A fresh bucket on the test server, reached directly or through `proxy`.
async fn setup(proxy: Option<&Proxy>) -> Option<(Connection, Connection, String)> {
    let endpoint = common::endpoint()?;
    let direct = Connection::new(common::settings_for(&endpoint), common::keys()).await;
    let via = match proxy {
        Some(p) => Connection::new(common::settings_for(&p.url()), common::keys()).await,
        None => direct.clone(),
    };
    let bucket = unique_bucket();
    direct.create_bucket(&bucket).await.expect("create bucket");
    Some((direct, via, bucket))
}

macro_rules! setup_or_skip {
    ($proxy:expr) => {
        match setup($proxy).await {
            Some(s) => s,
            None => {
                eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
                return;
            }
        }
    };
}

// ------------------------------------------------------------------ proxy

#[derive(Default, Clone)]
struct ProxyOptions {
    /// Bytes per second in each direction.
    rate: Option<u64>,
    /// Cut the connection once after this many bytes to the server.
    drop_up_after: Option<u64>,
    /// Cut the connection once after this many bytes from the server.
    drop_down_after: Option<u64>,
}

struct Proxy {
    port: u16,
    dropped: Arc<AtomicBool>,
    saw_range: Arc<AtomicBool>,
}

impl Proxy {
    fn url(&self) -> String {
        format!("http://127.0.0.1:{}", self.port)
    }
}

async fn target() -> Option<SocketAddr> {
    let endpoint = common::endpoint()?;
    let host = endpoint
        .trim_start_matches("http://")
        .trim_end_matches('/')
        .to_owned();
    tokio::net::lookup_host(host)
        .await
        .ok()?
        .find(|a| a.is_ipv4())
}

async fn start_proxy(options: ProxyOptions) -> Option<Proxy> {
    let target = target().await?;
    let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
    let port = listener.local_addr().unwrap().port();
    let dropped = Arc::new(AtomicBool::new(false));
    let saw_range = Arc::new(AtomicBool::new(false));
    let up = Arc::new(AtomicU64::new(0));
    let down = Arc::new(AtomicU64::new(0));
    let (d, r) = (dropped.clone(), saw_range.clone());
    tokio::spawn(async move {
        while let Ok((client, _)) = listener.accept().await {
            let Ok(server) = TcpStream::connect(target).await else {
                continue;
            };
            let (o, d, r, up, down) = (
                options.clone(),
                d.clone(),
                r.clone(),
                up.clone(),
                down.clone(),
            );
            tokio::spawn(async move {
                let (cr, cw) = client.into_split();
                let (sr, sw) = server.into_split();
                let to_server = pump(cr, sw, o.rate, o.drop_up_after, up, d.clone(), Some(r));
                let to_client = pump(sr, cw, o.rate, o.drop_down_after, down, d, None);
                // When one side ends (or is cut), both sockets close.
                tokio::select! {
                    _ = to_server => {}
                    _ = to_client => {}
                }
            });
        }
    });
    Some(Proxy {
        port,
        dropped,
        saw_range,
    })
}

async fn pump(
    mut from: tokio::net::tcp::OwnedReadHalf,
    mut to: tokio::net::tcp::OwnedWriteHalf,
    rate: Option<u64>,
    drop_after: Option<u64>,
    count: Arc<AtomicU64>,
    dropped: Arc<AtomicBool>,
    saw_range: Option<Arc<AtomicBool>>,
) {
    let mut buf = vec![0u8; 16 * 1024];
    loop {
        let n = match from.read(&mut buf).await {
            Ok(0) | Err(_) => return,
            Ok(n) => n,
        };
        if let Some(flag) = &saw_range {
            if String::from_utf8_lossy(&buf[..n])
                .to_ascii_lowercase()
                .contains("range: bytes=")
            {
                flag.store(true, Ordering::Relaxed);
            }
        }
        let total = count.fetch_add(n as u64, Ordering::Relaxed) + n as u64;
        if let Some(limit) = drop_after {
            if total >= limit && !dropped.swap(true, Ordering::Relaxed) {
                return;
            }
        }
        if to.write_all(&buf[..n]).await.is_err() {
            return;
        }
        if let Some(rate) = rate {
            tokio::time::sleep(Duration::from_secs_f64(n as f64 / rate as f64)).await;
        }
    }
}

// ------------------------------------------------------------------ tests

#[tokio::test]
async fn small_files_round_trip_one_at_a_time() {
    let (direct, conn, bucket) = setup_or_skip!(None);
    let dir = temp_dir("small");
    let files = [
        ("notes.txt", data(MIB, 1)),
        ("empty.bin", Vec::new()),
        ("c.jpg", data(3000, 2)),
    ];
    for (name, bytes) in &files {
        std::fs::write(dir.join(name), bytes).unwrap();
    }
    let (engine, recorder) = engine(EngineConfig {
        concurrency: 1,
        ..quick_config()
    });
    let items = files
        .iter()
        .map(|(name, bytes)| TransferItem::Upload {
            path: dir.join(name),
            key: format!("up/{name}"),
            size: bytes.len() as u64,
        })
        .collect();
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), items);
    let done = wait_done(&engine, batch.batch.id).await;
    assert!(
        done.iter().all(|f| f.state == TransferState::Done),
        "{done:?}"
    );

    // With one slot, never two at once.
    let mut running = 0i32;
    let mut most = 0;
    for c in recorder.changed.lock().unwrap().iter() {
        match c.state {
            TransferState::Running => running += 1,
            s if s.is_finished() => running -= 1,
            _ => {}
        }
        most = most.max(running);
    }
    assert_eq!(most, 1);

    let head = direct
        .client()
        .head_object()
        .bucket(&bucket)
        .key("up/notes.txt")
        .send()
        .await
        .unwrap();
    assert_eq!(head.content_type(), Some("text/plain"));

    // And back down.
    let out = dir.join("out");
    let items = files
        .iter()
        .map(|(name, bytes)| TransferItem::Download {
            key: format!("up/{name}"),
            dest: out.join(name),
            size: bytes.len() as u64,
        })
        .collect();
    let batch = engine.enqueue(conn.clone(), meta(Direction::Download, &bucket), items);
    let done = wait_done(&engine, batch.batch.id).await;
    assert!(
        done.iter().all(|f| f.state == TransferState::Done),
        "{done:?}"
    );
    for (name, bytes) in &files {
        assert_eq!(&std::fs::read(out.join(name)).unwrap(), bytes, "{name}");
    }
    assert_no_temp_files(&out);

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

fn assert_no_temp_files(dir: &Path) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for e in entries.flatten() {
            let name = e.file_name().to_string_lossy().into_owned();
            assert!(!name.ends_with(".s3ubject-download"), "left behind: {name}");
        }
    }
}

#[tokio::test]
async fn large_files_go_in_parts() {
    let (direct, conn, bucket) = setup_or_skip!(None);
    let dir = temp_dir("multipart");
    let bytes = data(30 * MIB, 3);
    let local = dir.join("big.bin");
    std::fs::write(&local, &bytes).unwrap();

    let (engine, recorder) = engine(quick_config());
    let item = TransferItem::Upload {
        path: local.clone(),
        key: "big.bin".into(),
        size: bytes.len() as u64,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), vec![item]);
    let done = wait_done(&engine, batch.batch.id).await;
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    assert_eq!(done[0].bytes_done, bytes.len() as u64);

    let head = direct
        .client()
        .head_object()
        .bucket(&bucket)
        .key("big.bin")
        .send()
        .await
        .unwrap();
    assert!(
        head.e_tag().unwrap().ends_with("-6\""),
        "{:?}",
        head.e_tag()
    );
    assert_eq!(download_bytes(&direct, &bucket, "big.bin").await, bytes);

    // Progress only grows and never passes the size.
    let mut last = 0;
    for p in recorder.progress.lock().unwrap().iter() {
        assert!(p.bytes_done >= last && p.bytes_done <= bytes.len() as u64);
        last = p.bytes_done;
    }

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn cancelling_a_multipart_upload_leaves_nothing_then_retry_finishes_it() {
    let Some(proxy) = start_proxy(ProxyOptions {
        rate: Some(20 * MIB),
        ..Default::default()
    })
    .await
    else {
        eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
        return;
    };
    let (direct, conn, bucket) = setup_or_skip!(Some(&proxy));
    let dir = temp_dir("cancel-up");
    let bytes = data(40 * MIB, 4);
    let local = dir.join("big.bin");
    std::fs::write(&local, &bytes).unwrap();

    let (engine, recorder) = engine(quick_config());
    let item = TransferItem::Upload {
        path: local,
        key: "big.bin".into(),
        size: bytes.len() as u64,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), vec![item]);
    let id = batch.batch.id;
    wait_progress(&recorder, id, 6 * MIB).await;
    engine.cancel(id);
    let done = wait_done(&engine, id).await;
    assert_eq!(done[0].state, TransferState::Cancelled);
    let err = direct
        .client()
        .head_object()
        .bucket(&bucket)
        .key("big.bin")
        .send()
        .await;
    assert!(err.is_err(), "no object after cancelling");
    assert_eq!(
        open_multipart_uploads(&direct, &bucket).await,
        0,
        "parts were aborted"
    );

    engine.retry(id);
    let done = wait_done(&engine, id).await;
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    assert_eq!(download_bytes(&direct, &bucket, "big.bin").await, bytes);

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn cancelling_a_download_leaves_no_file() {
    let Some(proxy) = start_proxy(ProxyOptions {
        rate: Some(10 * MIB),
        ..Default::default()
    })
    .await
    else {
        eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
        return;
    };
    let (direct, conn, bucket) = setup_or_skip!(Some(&proxy));
    direct
        .upload_bytes(&bucket, "big.bin", data(20 * MIB, 5))
        .await
        .unwrap();
    let dir = temp_dir("cancel-down");
    let dest = dir.join("big.bin");

    let (engine, recorder) = engine(quick_config());
    let item = TransferItem::Download {
        key: "big.bin".into(),
        dest: dest.clone(),
        size: 20 * MIB,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Download, &bucket), vec![item]);
    let id = batch.batch.id;
    wait_progress(&recorder, id, 2 * MIB).await;
    engine.cancel(id);
    let done = wait_done(&engine, id).await;
    assert_eq!(done[0].state, TransferState::Cancelled);
    assert!(!dest.exists());
    assert_no_temp_files(&dir);

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn an_upload_survives_a_dropped_connection() {
    let Some(proxy) = start_proxy(ProxyOptions {
        drop_up_after: Some(3 * MIB),
        ..Default::default()
    })
    .await
    else {
        eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
        return;
    };
    let (direct, conn, bucket) = setup_or_skip!(Some(&proxy));
    let dir = temp_dir("drop-up");
    let bytes = data(8 * MIB, 6);
    let local = dir.join("file.bin");
    std::fs::write(&local, &bytes).unwrap();

    let (engine, _) = engine(quick_config());
    let item = TransferItem::Upload {
        path: local,
        key: "file.bin".into(),
        size: bytes.len() as u64,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), vec![item]);
    let done = wait_done(&engine, batch.batch.id).await;
    assert!(
        proxy.dropped.load(Ordering::Relaxed),
        "the proxy cut the connection"
    );
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    assert_eq!(done[0].bytes_done, bytes.len() as u64, "counted once");
    assert_eq!(download_bytes(&direct, &bucket, "file.bin").await, bytes);

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn a_download_continues_where_the_connection_dropped() {
    let Some(proxy) = start_proxy(ProxyOptions {
        drop_down_after: Some(5 * MIB),
        ..Default::default()
    })
    .await
    else {
        eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
        return;
    };
    let (direct, conn, bucket) = setup_or_skip!(Some(&proxy));
    let bytes = data(12 * MIB, 7);
    direct
        .upload_bytes(&bucket, "file.bin", bytes.clone())
        .await
        .unwrap();
    let dir = temp_dir("drop-down");
    let dest = dir.join("file.bin");

    let (engine, _) = engine(quick_config());
    let item = TransferItem::Download {
        key: "file.bin".into(),
        dest: dest.clone(),
        size: bytes.len() as u64,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Download, &bucket), vec![item]);
    let done = wait_done(&engine, batch.batch.id).await;
    assert!(
        proxy.dropped.load(Ordering::Relaxed),
        "the proxy cut the connection"
    );
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    assert!(
        proxy.saw_range.load(Ordering::Relaxed),
        "asked for the rest with Range"
    );
    assert_eq!(std::fs::read(&dest).unwrap(), bytes);
    assert_no_temp_files(&dir);

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn lasting_errors_fail_without_retrying() {
    let (direct, conn, bucket) = setup_or_skip!(None);
    let dir = temp_dir("lasting");
    let local = dir.join("a.txt");
    std::fs::write(&local, b"hello").unwrap();
    let (engine, _) = engine(EngineConfig {
        base_backoff: Duration::from_secs(5),
        ..quick_config()
    });
    let item = TransferItem::Upload {
        path: local,
        key: "a.txt".into(),
        size: 5,
    };
    let started = Instant::now();
    let batch = engine.enqueue(
        conn.clone(),
        meta(Direction::Upload, "s3ubject-no-such-bucket-x"),
        vec![item],
    );
    let done = wait_done(&engine, batch.batch.id).await;
    assert_eq!(done[0].state, TransferState::Failed);
    assert_eq!(
        done[0].error.as_ref().unwrap().kind,
        ErrorKind::NoSuchBucket
    );
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "no backoff waits"
    );

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[tokio::test]
async fn folders_keep_their_structure_both_ways() {
    let (direct, conn, bucket) = setup_or_skip!(None);
    let dir = temp_dir("folders");
    let tree = dir.join("tree");
    std::fs::create_dir_all(tree.join("sub/deeper")).unwrap();
    std::fs::create_dir_all(tree.join("empty")).unwrap();
    std::fs::write(tree.join("a.txt"), b"a").unwrap();
    std::fs::write(tree.join(".DS_Store"), b"x").unwrap();
    std::fs::write(tree.join("sub/b.txt"), b"bb").unwrap();
    std::fs::write(tree.join("sub/deeper/c.txt"), b"ccc").unwrap();

    let summary = conn
        .inspect_folder(&bucket, &tree, "in/", true)
        .await
        .unwrap();
    assert_eq!(
        (
            summary.name.as_str(),
            summary.files,
            summary.bytes,
            summary.existing
        ),
        ("tree", 3, 6, 0)
    );

    let (engine, _) = engine(quick_config());
    let items = conn
        .plan_folder_upload(&bucket, &tree, "in/", true, false)
        .await
        .unwrap();
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), items);
    let done = wait_done(&engine, batch.batch.id).await;
    assert!(
        done.iter().all(|f| f.state == TransferState::Done),
        "{done:?}"
    );

    let mut keys: Vec<String> = direct
        .list_keys(&bucket, "")
        .await
        .unwrap()
        .into_iter()
        .collect();
    keys.sort();
    assert_eq!(
        keys,
        vec![
            "in/tree/a.txt",
            "in/tree/empty/",
            "in/tree/sub/b.txt",
            "in/tree/sub/deeper/c.txt"
        ]
    );
    let again = conn
        .inspect_folder(&bucket, &tree, "in/", true)
        .await
        .unwrap();
    assert_eq!(again.existing, 3);
    let nothing_new = conn
        .plan_folder_upload(&bucket, &tree, "in/", true, false)
        .await
        .unwrap();
    assert!(nothing_new.is_empty(), "{nothing_new:?}");

    // Down again into a new folder, twice: the second gets a number.
    let out = dir.join("out");
    std::fs::create_dir_all(&out).unwrap();
    for expected in ["tree", "tree (2)"] {
        let (root, items) = conn
            .plan_prefix_download(&bucket, "in/tree/", &out)
            .await
            .unwrap();
        assert_eq!(root, out.join(expected));
        let batch = engine.enqueue(conn.clone(), meta(Direction::Download, &bucket), items);
        let done = wait_done(&engine, batch.batch.id).await;
        assert!(
            done.iter().all(|f| f.state == TransferState::Done),
            "{done:?}"
        );
        assert_eq!(
            std::fs::read(root.join("sub/deeper/c.txt")).unwrap(),
            b"ccc"
        );
        assert!(root.join("empty").is_dir());
        assert!(!root.join(".DS_Store").exists());
    }

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

// ---------------------------------------------------------- over 5 GiB

/// The same bytes as `data`, made a piece at a time, so files of many
/// gigabytes can be written and checked without holding them in memory.
struct Pattern(u64);

impl Pattern {
    fn new(seed: u64) -> Self {
        Pattern(
            seed.wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407),
        )
    }
    fn fill(&mut self, buf: &mut [u8]) {
        for b in buf {
            self.0 = self
                .0
                .wrapping_mul(6364136223846793005)
                .wrapping_add(1442695040888963407);
            *b = (self.0 >> 33) as u8;
        }
    }
}

/// A file over S3's 5 GiB limit for a single PUT, up and down with the
/// engine's real settings. Needs about twice the file size free on disk
/// (the server's copy and the download; the original is removed once it
/// is up), so it only runs when asked:
///
/// `S3UBJECT_TEST_ENDPOINT=http://localhost:9000 cargo test -p s3ubject-core --test transfers -- --ignored over_5`
///
/// `S3UBJECT_HUGE_BYTES` changes the size (default 5.25 GiB).
#[tokio::test]
#[ignore = "writes gigabytes; run with --ignored"]
async fn a_file_over_5_gib_goes_up_and_comes_back_whole() {
    use std::io::{BufReader, BufWriter, Read, Write};

    let (direct, conn, bucket) = setup_or_skip!(None);
    let size: u64 = std::env::var("S3UBJECT_HUGE_BYTES")
        .ok()
        .and_then(|v| v.parse().ok())
        .unwrap_or(5 * 1024 * MIB + 256 * MIB);
    let config = EngineConfig::default();
    let dir = temp_dir("huge");
    let local = dir.join("huge.bin");
    let mut buf = vec![0u8; 8 * MIB as usize];

    let mut pattern = Pattern::new(5);
    let mut out = BufWriter::new(std::fs::File::create(&local).unwrap());
    let mut left = size;
    while left > 0 {
        let n = left.min(buf.len() as u64) as usize;
        pattern.fill(&mut buf[..n]);
        out.write_all(&buf[..n]).unwrap();
        left -= n as u64;
    }
    out.into_inner().unwrap().sync_all().unwrap();

    let (engine, recorder) = engine(config.clone());
    let started = Instant::now();
    let item = TransferItem::Upload {
        path: local.clone(),
        key: "huge.bin".into(),
        size,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Upload, &bucket), vec![item]);
    let done = wait_done_within(&engine, batch.batch.id, Duration::from_secs(1800)).await;
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    assert_eq!(done[0].bytes_done, size);
    eprintln!("up: {:.1?}", started.elapsed());
    std::fs::remove_file(&local).unwrap();

    let part = size.div_ceil(10_000).div_ceil(MIB) * MIB;
    let parts = size.div_ceil(part.max(config.min_part_size));
    let head = direct
        .client()
        .head_object()
        .bucket(&bucket)
        .key("huge.bin")
        .send()
        .await
        .unwrap();
    assert_eq!(head.content_length(), Some(size as i64));
    assert!(
        head.e_tag().unwrap().ends_with(&format!("-{parts}\"")),
        "expected {parts} parts: {:?}",
        head.e_tag()
    );
    let mut last = 0;
    for p in recorder.progress.lock().unwrap().iter() {
        assert!(p.bytes_done >= last && p.bytes_done <= size);
        last = p.bytes_done;
    }

    let dest = dir.join("back.bin");
    let started = Instant::now();
    let item = TransferItem::Download {
        key: "huge.bin".into(),
        dest: dest.clone(),
        size,
    };
    let batch = engine.enqueue(conn.clone(), meta(Direction::Download, &bucket), vec![item]);
    let done = wait_done_within(&engine, batch.batch.id, Duration::from_secs(1800)).await;
    assert_eq!(done[0].state, TransferState::Done, "{:?}", done[0].error);
    eprintln!("down: {:.1?}", started.elapsed());
    assert_no_temp_files(&dir);

    // Compare with the pattern again, a piece at a time.
    assert_eq!(std::fs::metadata(&dest).unwrap().len(), size);
    let mut pattern = Pattern::new(5);
    let mut expected = vec![0u8; buf.len()];
    let mut file = BufReader::new(std::fs::File::open(&dest).unwrap());
    let mut offset = 0u64;
    while offset < size {
        let n = (size - offset).min(buf.len() as u64) as usize;
        file.read_exact(&mut buf[..n]).unwrap();
        pattern.fill(&mut expected[..n]);
        assert!(
            buf[..n] == expected[..n],
            "bytes differ near offset {offset}"
        );
        offset += n as u64;
    }

    std::fs::remove_dir_all(&dir).ok();
    empty_bucket(&direct, &bucket).await;
}

#[test]
fn the_pattern_matches_data() {
    let mut p = Pattern::new(9);
    let mut a = vec![0u8; 1000];
    p.fill(&mut a[..300]);
    p.fill(&mut a[300..]);
    assert_eq!(a, data(1000, 9));
}
