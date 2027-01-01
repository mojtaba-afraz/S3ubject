//! The S3 side of S3ubject, with no UI framework in it: building a client
//! for a connection and every storage operation the app offers. The desktop
//! app (`src-tauri`) is a thin layer over this crate; a mobile build or a
//! CLI can use it the same way.
//!
//! Keys are passed in by the caller. Where they are kept (the OS keychain in
//! the desktop app) is not this crate's business.

mod capacity;
mod error;
mod objects;
mod transfer;

pub use capacity::ServerCapacity;
pub use error::{Error, ErrorKind, Result};
pub use objects::{
    BucketInfo, LargeObject, ListObjectsResult, ObjectInfo, TextPreview, UsageEntry, UsagePart,
    MAX_PREVIEW_BYTES,
};
pub use transfer::{
    is_hidden, safe_join, unique_path, BatchId, BatchInfo, BatchMeta, BatchSnapshot, Direction,
    EngineConfig, FolderSummary, ProgressInfo, TransferEngine, TransferId, TransferInfo,
    TransferItem, TransferListener, TransferState, MAX_CONCURRENCY,
};

use aws_config::BehaviorVersion;
use aws_sdk_s3::Client;
use serde::{Deserialize, Serialize};

/// A connection's access key pair.
#[derive(Clone, Serialize, Deserialize)]
pub struct Keys {
    pub access_key: String,
    pub secret_key: String,
}

impl Keys {
    /// Keys as typed into a form: surrounding spaces are dropped.
    pub fn new(access_key: &str, secret_key: &str) -> Self {
        Keys {
            access_key: access_key.trim().to_owned(),
            secret_key: secret_key.trim().to_owned(),
        }
    }
}

// Keep secrets out of logs and error messages.
impl std::fmt::Debug for Keys {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Keys").finish_non_exhaustive()
    }
}

/// Where a connection points. An empty or missing endpoint means the
/// provider's default (AWS).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Settings {
    pub region: String,
    pub endpoint: Option<String>,
}

impl Settings {
    pub fn new(region: &str, endpoint: Option<&str>) -> Self {
        Settings {
            region: region.to_owned(),
            endpoint: endpoint
                .map(str::trim)
                .filter(|e| !e.is_empty())
                .map(str::to_owned),
        }
    }

    /// The endpoint as a full URL; a bare host means HTTPS.
    pub fn endpoint_url(&self) -> Option<String> {
        self.endpoint.as_deref().and_then(endpoint_url)
    }
}

/// A full URL for a custom endpoint; a bare host means HTTPS.
pub fn endpoint_url(endpoint: &str) -> Option<String> {
    let endpoint = endpoint.trim();
    if endpoint.is_empty() {
        None
    } else if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
        Some(endpoint.to_owned())
    } else {
        Some(format!("https://{endpoint}"))
    }
}

/// A ready S3 client for one connection. Cheap to clone: clones share the
/// client's connection pool.
#[derive(Clone)]
pub struct Connection {
    settings: Settings,
    keys: Keys,
    client: Client,
}

impl std::fmt::Debug for Connection {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Connection")
            .field("settings", &self.settings)
            .finish_non_exhaustive()
    }
}

impl Connection {
    pub async fn new(settings: Settings, keys: Keys) -> Self {
        let credentials = aws_sdk_s3::config::Credentials::new(
            &keys.access_key,
            &keys.secret_key,
            None,
            None,
            "s3ubject",
        );

        let mut builder = aws_config::defaults(BehaviorVersion::latest())
            .credentials_provider(credentials)
            .region(aws_config::Region::new(settings.region.clone()));

        let url = settings.endpoint_url();
        if let Some(url) = &url {
            builder = builder.endpoint_url(url);
        }

        let sdk_config = builder.load().await;
        // S3-compatible servers mostly want bucket names in the path, not
        // in the host name.
        let s3_config = aws_sdk_s3::Config::new(&sdk_config)
            .to_builder()
            .force_path_style(url.is_some())
            .build();

        Connection {
            settings,
            keys,
            client: Client::from_conf(s3_config),
        }
    }

    pub fn settings(&self) -> &Settings {
        &self.settings
    }

    /// The underlying SDK client, for anything this crate does not cover.
    pub fn client(&self) -> &Client {
        &self.client
    }
}
