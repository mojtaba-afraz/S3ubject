//! Runs every operation against a real S3 server. Skipped unless
//! S3UBJECT_TEST_ENDPOINT is set, e.g. with the MinIO from docker-compose.yml:
//!
//!   docker compose up -d
//!   S3UBJECT_TEST_ENDPOINT=http://localhost:9000 cargo test -p s3ubject-core --test minio
//!
//! The keys default to MinIO's local test values (minioadmin). Each run
//! works in a bucket of its own and deletes it at the end.

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use s3ubject_core::{Connection, ErrorKind, Keys, Settings};

fn env(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_owned())
}

/// The test server, or `None` (test skipped) when none is set.
fn server() -> Option<(Settings, Keys)> {
    let endpoint = std::env::var("S3UBJECT_TEST_ENDPOINT").ok()?;
    let settings = Settings::new(&env("S3UBJECT_TEST_REGION", "us-east-1"), Some(&endpoint));
    let keys = Keys::new(
        &env("S3UBJECT_TEST_ACCESS_KEY", "minioadmin"),
        &env("S3UBJECT_TEST_SECRET_KEY", "minioadmin"),
    );
    Some((settings, keys))
}

macro_rules! server_or_skip {
    () => {
        match server() {
            Some(s) => s,
            None => {
                eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
                return;
            }
        }
    };
}

fn unique_bucket() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!(
        "s3ubject-test-{}-{}",
        std::process::id(),
        nanos % 1_000_000_000
    )
}

#[tokio::test]
async fn every_operation() {
    let (settings, keys) = server_or_skip!();
    let conn = Connection::new(settings, keys).await;
    let bucket = unique_bucket();

    conn.create_bucket(&bucket).await.expect("create bucket");
    let result = run(&conn, &bucket).await;

    // Clean up whatever happened, then report.
    for key in ["photo.jpg", "docs/notes.txt", "docs/"] {
        let _ = conn.delete_object(&bucket, key).await;
    }
    let _ = conn.client().delete_bucket().bucket(&bucket).send().await;
    result.unwrap();
}

async fn run(conn: &Connection, bucket: &str) -> Result<(), String> {
    let fail = |what: &str, e: s3ubject_core::Error| format!("{what}: {e} ({:?})", e.kind);

    let buckets = conn
        .list_buckets()
        .await
        .map_err(|e| fail("list buckets", e))?;
    assert!(
        buckets.iter().any(|b| b.name == bucket),
        "new bucket is listed"
    );

    // A file uploaded from disk, one from memory, and a folder.
    let dir = std::env::temp_dir().join(format!("{bucket}-upload"));
    std::fs::create_dir_all(&dir).unwrap();
    let local = dir.join("photo.jpg");
    std::fs::write(&local, vec![7u8; 2048]).unwrap();
    conn.upload_file(bucket, "photo.jpg", &local)
        .await
        .map_err(|e| fail("upload file", e))?;
    std::fs::remove_dir_all(&dir).ok();

    let text = "line one\nline two\n".repeat(50);
    conn.upload_bytes(bucket, "docs/notes.txt", text.clone().into_bytes())
        .await
        .map_err(|e| fail("upload bytes", e))?;
    conn.create_folder(bucket, "docs")
        .await
        .map_err(|e| fail("create folder", e))?;

    // The root shows one file and one folder; the folder shows its file.
    let root = conn
        .list_objects(bucket, None, None)
        .await
        .map_err(|e| fail("list root", e))?;
    assert_eq!(root.prefixes, vec!["docs/".to_owned()]);
    assert_eq!(root.objects.len(), 1);
    assert_eq!(
        (root.objects[0].key.as_str(), root.objects[0].size),
        ("photo.jpg", 2048)
    );
    let docs = conn
        .list_objects(bucket, Some("docs/"), None)
        .await
        .map_err(|e| fail("list folder", e))?;
    assert!(docs.objects.iter().any(|o| o.key == "docs/notes.txt"));

    let exist = conn
        .objects_exist(bucket, &["photo.jpg".to_owned(), "missing.txt".to_owned()])
        .await;
    assert_eq!(exist, vec![Some(true), Some(false)]);

    let preview = conn
        .preview_text(bucket, "docs/notes.txt", 16)
        .await
        .map_err(|e| fail("preview", e))?;
    assert_eq!(preview.text, "line one\nline tw");
    assert!(preview.truncated);
    let whole = conn
        .preview_text(bucket, "docs/notes.txt", 1 << 20)
        .await
        .map_err(|e| fail("preview all", e))?;
    assert_eq!(whole.text, text);
    assert!(!whole.truncated);

    // One page at a time, then all at once: the same totals.
    let first = conn
        .scan_usage(bucket, None, 1)
        .await
        .map_err(|e| fail("usage", e))?;
    assert_eq!(first.objects, 2, "the folder placeholder is not counted");
    assert_eq!(first.bytes, 2048 + text.len() as u64);
    assert_eq!(first.by_folder["docs"].objects, 1);
    assert_eq!(first.by_ext["jpg"].bytes, 2048);
    assert!(first.continuation_token.is_none());

    // A presigned link downloads without keys.
    let url = conn
        .presigned_get_url(bucket, "docs/notes.txt", Duration::from_secs(60))
        .await
        .map_err(|e| fail("presign", e))?;
    let body = reqwest::get(&url).await.unwrap().text().await.unwrap();
    assert_eq!(body, text);

    // MinIO's root user may read the admin API.
    let capacity = conn
        .server_capacity()
        .await
        .expect("MinIO reports its drive space");
    assert!(capacity.total > 0 && capacity.free <= capacity.total);

    // Errors carry a kind.
    let err = conn.create_bucket(bucket).await.expect_err("bucket exists");
    assert_eq!(err.kind, ErrorKind::BucketTaken, "{err}");
    let err = conn
        .preview_text(bucket, "missing.txt", 10)
        .await
        .expect_err("no such key");
    assert_eq!(err.kind, ErrorKind::NoSuchKey, "{err}");
    let err = conn
        .list_objects("s3ubject-no-such-bucket-x", None, None)
        .await
        .expect_err("no bucket");
    assert_eq!(err.kind, ErrorKind::NoSuchBucket, "{err}");

    for key in ["photo.jpg", "docs/notes.txt", "docs/"] {
        conn.delete_object(bucket, key)
            .await
            .map_err(|e| fail("delete", e))?;
    }
    let empty = conn
        .list_objects(bucket, None, None)
        .await
        .map_err(|e| fail("list after delete", e))?;
    assert!(empty.objects.is_empty() && empty.prefixes.is_empty());
    Ok(())
}

#[tokio::test]
async fn wrong_keys() {
    let (settings, _) = server_or_skip!();
    let conn = Connection::new(settings, Keys::new("s3ubject-wrong", "not-the-secret")).await;
    let err = conn.list_buckets().await.expect_err("wrong keys fail");
    assert_eq!(err.kind, ErrorKind::InvalidCredentials, "{err}");
    assert_eq!(conn.server_capacity().await, None);
}

#[tokio::test]
async fn nothing_listening() {
    // No server needed: nothing listens on port 1.
    let settings = Settings::new("us-east-1", Some("http://127.0.0.1:1"));
    let conn = Connection::new(settings, Keys::new("a", "b")).await;
    let err = conn.list_buckets().await.expect_err("no server");
    assert_eq!(err.kind, ErrorKind::Unreachable, "{err}");
}
