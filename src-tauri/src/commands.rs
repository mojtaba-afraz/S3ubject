use aws_config::BehaviorVersion;
use aws_sdk_s3::Client;
use serde::{Deserialize, Serialize};

use crate::credentials::{self, Credentials};

/// Full error text, including the S3 error code (e.g. `InvalidAccessKeyId`),
/// instead of the SDK's bare "service error". The frontend maps known codes
/// to plain words and keeps this text as "details".
fn describe<E: std::error::Error>(err: E) -> String {
    aws_sdk_s3::error::DisplayErrorContext(err).to_string()
}

/// A saved connection, as the frontend knows it: no keys. The keys are
/// loaded from the system keychain by `id`.
#[derive(Debug, Deserialize)]
pub struct ConnectionRef {
    pub id: String,
    pub region: String,
    pub endpoint: Option<String>,
}

/// A connection that is being set up and is not saved yet: the keys come
/// straight from the form, only to test them. No `Debug`, so the keys
/// cannot end up in a log.
#[derive(Deserialize)]
pub struct ConnectionDraft {
    pub region: String,
    pub endpoint: Option<String>,
    pub access_key: String,
    pub secret_key: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct BucketInfo {
    pub name: String,
    pub creation_date: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ObjectInfo {
    pub key: String,
    pub size: u64,
    pub last_modified: Option<String>,
    pub e_tag: Option<String>,
    pub storage_class: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ListObjectsResult {
    pub objects: Vec<ObjectInfo>,
    pub prefixes: Vec<String>,
    pub continuation_token: Option<String>,
}

/// An empty endpoint means "use the provider's default" (AWS).
fn custom_endpoint(endpoint: &Option<String>) -> Option<&str> {
    endpoint.as_deref().map(str::trim).filter(|e| !e.is_empty())
}

/// A full URL for a custom endpoint; a bare host means HTTPS.
pub(crate) fn endpoint_url(endpoint: &str) -> Option<String> {
    let endpoint = endpoint.trim();
    if endpoint.is_empty() {
        None
    } else if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
        Some(endpoint.to_owned())
    } else {
        Some(format!("https://{endpoint}"))
    }
}

async fn build_client(region: &str, endpoint: Option<&str>, keys: Credentials) -> Client {
    let credentials = aws_sdk_s3::config::Credentials::new(
        keys.access_key,
        keys.secret_key,
        None,
        None,
        "s3ubject",
    );

    let mut builder = aws_config::defaults(BehaviorVersion::latest())
        .credentials_provider(credentials)
        .region(aws_config::Region::new(region.to_owned()));

    if let Some(url) = endpoint.and_then(endpoint_url) {
        builder = builder.endpoint_url(url);
    }

    let sdk_config = builder.load().await;
    let s3_config = aws_sdk_s3::Config::new(&sdk_config)
        .to_builder()
        .force_path_style(endpoint.is_some())
        .build();

    Client::from_conf(s3_config)
}

/// Client for a saved connection, with its keys read from the keychain.
async fn client_for(connection: &ConnectionRef) -> Result<Client, String> {
    let keys = credentials::load(&connection.id).await?;
    Ok(build_client(
        &connection.region,
        custom_endpoint(&connection.endpoint),
        keys,
    )
    .await)
}

async fn fetch_buckets(client: &Client) -> Result<Vec<BucketInfo>, String> {
    let response = client.list_buckets().send().await.map_err(describe)?;

    let buckets = response
        .buckets()
        .iter()
        .map(|b| BucketInfo {
            name: b.name().unwrap_or_default().to_string(),
            creation_date: b.creation_date().map(|d| d.to_string()),
        })
        .collect();

    Ok(buckets)
}

/// Checks keys that are not saved yet, and returns the buckets they can see.
#[tauri::command]
pub async fn test_connection(draft: ConnectionDraft) -> Result<Vec<BucketInfo>, String> {
    let keys = Credentials {
        access_key: draft.access_key.trim().to_owned(),
        secret_key: draft.secret_key.trim().to_owned(),
    };
    let client = build_client(&draft.region, custom_endpoint(&draft.endpoint), keys).await;
    fetch_buckets(&client).await
}

#[tauri::command]
pub async fn list_buckets(connection: ConnectionRef) -> Result<Vec<BucketInfo>, String> {
    fetch_buckets(&client_for(&connection).await?).await
}

#[tauri::command]
pub async fn list_objects(
    connection: ConnectionRef,
    bucket: String,
    prefix: Option<String>,
    continuation_token: Option<String>,
) -> Result<ListObjectsResult, String> {
    let client = client_for(&connection).await?;

    let mut req = client.list_objects_v2().bucket(&bucket).delimiter("/");

    if let Some(p) = prefix {
        req = req.prefix(p);
    }
    if let Some(token) = continuation_token {
        req = req.continuation_token(token);
    }

    let response = req.send().await.map_err(describe)?;

    let objects = response
        .contents()
        .iter()
        .map(|o| ObjectInfo {
            key: o.key().unwrap_or_default().to_string(),
            size: o.size().unwrap_or(0) as u64,
            last_modified: o.last_modified().map(|d| d.to_string()),
            e_tag: o.e_tag().map(|s| s.to_string()),
            storage_class: o.storage_class().map(|s| s.as_str().to_string()),
        })
        .collect();

    let prefixes = response
        .common_prefixes()
        .iter()
        .filter_map(|p| p.prefix().map(|s| s.to_string()))
        .collect();

    Ok(ListObjectsResult {
        objects,
        prefixes,
        continuation_token: response.next_continuation_token().map(|s| s.to_string()),
    })
}

#[tauri::command]
pub async fn upload_object(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    file_path: String,
) -> Result<String, String> {
    let client = client_for(&connection).await?;
    let body = tokio::fs::read(&file_path).await.map_err(describe)?;

    client
        .put_object()
        .bucket(&bucket)
        .key(&key)
        .body(body.into())
        .send()
        .await
        .map_err(describe)?;

    Ok(format!("Uploaded {key} to {bucket}"))
}

#[tauri::command]
pub async fn delete_object(
    connection: ConnectionRef,
    bucket: String,
    key: String,
) -> Result<(), String> {
    let client = client_for(&connection).await?;
    client
        .delete_object()
        .bucket(&bucket)
        .key(&key)
        .send()
        .await
        .map_err(describe)?;
    Ok(())
}

#[tauri::command]
pub async fn create_bucket(connection: ConnectionRef, name: String) -> Result<(), String> {
    use aws_sdk_s3::types::{BucketLocationConstraint, CreateBucketConfiguration};

    let client = client_for(&connection).await?;
    let mut req = client.create_bucket().bucket(&name);

    // AWS S3 needs LocationConstraint for every region except us-east-1.
    // Skip for S3-compatible services (they use a custom endpoint).
    if custom_endpoint(&connection.endpoint).is_none() && connection.region != "us-east-1" {
        let constraint = BucketLocationConstraint::from(connection.region.as_str());
        let cfg = CreateBucketConfiguration::builder()
            .location_constraint(constraint)
            .build();
        req = req.create_bucket_configuration(cfg);
    }

    req.send().await.map_err(describe)?;
    Ok(())
}

#[tauri::command]
pub async fn create_folder(
    connection: ConnectionRef,
    bucket: String,
    key: String,
) -> Result<(), String> {
    let client = client_for(&connection).await?;
    // S3 "folders" are zero-byte objects whose key ends with a slash.
    let folder_key = if key.ends_with('/') {
        key
    } else {
        format!("{key}/")
    };
    client
        .put_object()
        .bucket(&bucket)
        .key(&folder_key)
        .content_length(0)
        .body(aws_sdk_s3::primitives::ByteStream::from_static(b""))
        .send()
        .await
        .map_err(describe)?;
    Ok(())
}

#[tauri::command]
pub async fn get_presigned_url(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    expires_in_seconds: u64,
) -> Result<String, String> {
    use aws_sdk_s3::presigning::PresigningConfig;
    use std::time::Duration;

    let client = client_for(&connection).await?;
    let presigning_config =
        PresigningConfig::expires_in(Duration::from_secs(expires_in_seconds)).map_err(describe)?;

    let presigned = client
        .get_object()
        .bucket(&bucket)
        .key(&key)
        .presigned(presigning_config)
        .await
        .map_err(describe)?;

    Ok(presigned.uri().to_string())
}

/// One object counted by a usage scan.
#[derive(Debug, Default, Serialize)]
pub struct UsageEntry {
    pub objects: u64,
    pub bytes: u64,
}

#[derive(Debug, Serialize)]
pub struct LargeObject {
    pub key: String,
    pub size: u64,
}

/// Totals for one stretch of a bucket. The frontend adds the stretches up,
/// so a scan can show progress and be stopped at any point.
#[derive(Debug, Default, Serialize)]
pub struct UsagePart {
    pub objects: u64,
    pub bytes: u64,
    /// By lower-case file extension ("" for none).
    pub by_ext: std::collections::HashMap<String, UsageEntry>,
    /// By top-level folder ("" for files at the bucket root).
    pub by_folder: std::collections::HashMap<String, UsageEntry>,
    /// The biggest objects seen in this stretch.
    pub largest: Vec<LargeObject>,
    /// Set while there is more to scan.
    pub continuation_token: Option<String>,
}

const LARGEST_KEPT: usize = 8;

/// Counts up to `max_pages` pages (1000 objects each) of a bucket, all
/// folders included, and returns only totals: no object list crosses over.
#[tauri::command]
pub async fn scan_usage(
    connection: ConnectionRef,
    bucket: String,
    continuation_token: Option<String>,
    max_pages: Option<u32>,
) -> Result<UsagePart, String> {
    let client = client_for(&connection).await?;
    let mut part = UsagePart::default();
    let mut token = continuation_token;
    for _ in 0..max_pages.unwrap_or(10).max(1) {
        let mut req = client.list_objects_v2().bucket(&bucket);
        if let Some(t) = token.take() {
            req = req.continuation_token(t);
        }
        let response = req.send().await.map_err(describe)?;
        for o in response.contents() {
            let key = o.key().unwrap_or_default();
            let size = o.size().unwrap_or(0).max(0) as u64;
            // "folder/" placeholders hold nothing.
            if key.ends_with('/') && size == 0 {
                continue;
            }
            part.objects += 1;
            part.bytes += size;
            let name = key.rsplit('/').next().unwrap_or(key);
            let ext = match name.rfind('.') {
                Some(i) if i > 0 => name[i + 1..].to_lowercase(),
                _ => String::new(),
            };
            let e = part.by_ext.entry(ext).or_default();
            e.objects += 1;
            e.bytes += size;
            let folder = key
                .split_once('/')
                .map(|(f, _)| f.to_string())
                .unwrap_or_default();
            let f = part.by_folder.entry(folder).or_default();
            f.objects += 1;
            f.bytes += size;
            if part.largest.len() < LARGEST_KEPT
                || part.largest.last().is_some_and(|l| size > l.size)
            {
                part.largest.push(LargeObject {
                    key: key.to_string(),
                    size,
                });
                part.largest.sort_by_key(|l| std::cmp::Reverse(l.size));
                part.largest.truncate(LARGEST_KEPT);
            }
        }
        token = response.next_continuation_token().map(|s| s.to_string());
        if token.is_none() {
            break;
        }
    }
    part.continuation_token = token;
    Ok(part)
}

/// A local file picked or dropped for upload.
#[derive(Debug, Serialize)]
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

/// Whether each key already exists in the bucket, so an upload can warn
/// before it replaces something. Asks the server (HEAD) instead of trusting
/// the loaded listing, which may be partial or still loading. `None` means
/// it could not be checked (e.g. no permission to read the object).
#[tauri::command]
pub async fn objects_exist(
    connection: ConnectionRef,
    bucket: String,
    keys: Vec<String>,
) -> Result<Vec<Option<bool>>, String> {
    let client = client_for(&connection).await?;
    let mut found = Vec::with_capacity(keys.len());
    for key in keys {
        let result = client.head_object().bucket(&bucket).key(&key).send().await;
        found.push(match result {
            Ok(_) => Some(true),
            Err(err) if err.as_service_error().is_some_and(|e| e.is_not_found()) => Some(false),
            Err(_) => None,
        });
    }
    Ok(found)
}

#[derive(Debug, Serialize)]
pub struct TextPreview {
    pub text: String,
    /// The object is longer than what was read.
    pub truncated: bool,
}

/// The first `max_bytes` of an object as text, for the preview panel. Read
/// in Rust because a browser fetch of a presigned URL is blocked by CORS on
/// most providers.
#[tauri::command]
pub async fn preview_object_text(
    connection: ConnectionRef,
    bucket: String,
    key: String,
    max_bytes: u64,
) -> Result<TextPreview, String> {
    let client = client_for(&connection).await?;
    let max_bytes = max_bytes.clamp(1, 1024 * 1024);
    let response = client
        .get_object()
        .bucket(&bucket)
        .key(&key)
        .range(format!("bytes=0-{}", max_bytes - 1))
        .send()
        .await
        .map_err(describe)?;
    let total = response
        .content_range()
        .and_then(|r| r.rsplit('/').next())
        .and_then(|n| n.parse::<u64>().ok());
    let bytes = response
        .body
        .collect()
        .await
        .map_err(describe)?
        .into_bytes();
    let truncated = total.map_or(bytes.len() as u64 >= max_bytes, |t| t > bytes.len() as u64);
    Ok(TextPreview {
        text: String::from_utf8_lossy(&bytes).into_owned(),
        truncated,
    })
}
