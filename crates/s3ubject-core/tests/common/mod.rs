//! Shared by the integration tests: the test server and fresh bucket names.
//!
//! The tests are skipped unless S3UBJECT_TEST_ENDPOINT is set, e.g. with
//! the MinIO from docker-compose.yml:
//!
//!   docker compose up -d
//!   S3UBJECT_TEST_ENDPOINT=http://localhost:9000 cargo test -p s3ubject-core
//!
//! The keys default to MinIO's local test values (minioadmin).

#![allow(dead_code)]

use std::sync::atomic::{AtomicU32, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use s3ubject_core::{Keys, Settings};

pub fn env(name: &str, default: &str) -> String {
    std::env::var(name).unwrap_or_else(|_| default.to_owned())
}

/// The test server's URL, or `None` (test skipped) when none is set.
pub fn endpoint() -> Option<String> {
    std::env::var("S3UBJECT_TEST_ENDPOINT").ok()
}

pub fn keys() -> Keys {
    Keys::new(
        &env("S3UBJECT_TEST_ACCESS_KEY", "minioadmin"),
        &env("S3UBJECT_TEST_SECRET_KEY", "minioadmin"),
    )
}

pub fn settings_for(endpoint: &str) -> Settings {
    Settings::new(&env("S3UBJECT_TEST_REGION", "us-east-1"), Some(endpoint))
}

/// The test server, or `None` (test skipped) when none is set.
pub fn server() -> Option<(Settings, Keys)> {
    let endpoint = endpoint()?;
    Some((settings_for(&endpoint), keys()))
}

#[macro_export]
macro_rules! server_or_skip {
    () => {
        match common::server() {
            Some(s) => s,
            None => {
                eprintln!("skipped: S3UBJECT_TEST_ENDPOINT is not set");
                return;
            }
        }
    };
}

pub fn unique_bucket() -> String {
    // The clock alone is not enough: on macOS it moves in microseconds, so
    // tests starting together could get the same name.
    static NEXT: AtomicU32 = AtomicU32::new(0);
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    format!(
        "s3ubject-test-{}-{}-{}",
        std::process::id(),
        nanos % 1_000_000_000,
        NEXT.fetch_add(1, Ordering::Relaxed)
    )
}
