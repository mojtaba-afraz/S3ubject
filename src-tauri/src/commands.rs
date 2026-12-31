use aws_config::BehaviorVersion;
use aws_sdk_s3::Client;
use serde::{Deserialize, Serialize};

use crate::credentials::{self, Credentials};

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

    if let Some(endpoint) = endpoint {
        let url = if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
            endpoint.to_owned()
        } else {
            format!("https://{endpoint}")
        };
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
    let response = client
        .list_buckets()
        .send()
        .await
        .map_err(|e| e.to_string())?;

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

    let response = req.send().await.map_err(|e| e.to_string())?;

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
    let body = tokio::fs::read(&file_path)
        .await
        .map_err(|e| e.to_string())?;

    client
        .put_object()
        .bucket(&bucket)
        .key(&key)
        .body(body.into())
        .send()
        .await
        .map_err(|e| e.to_string())?;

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
        .map_err(|e| e.to_string())?;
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

    req.send().await.map_err(|e| e.to_string())?;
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
        .map_err(|e| e.to_string())?;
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
    let presigning_config = PresigningConfig::expires_in(Duration::from_secs(expires_in_seconds))
        .map_err(|e| e.to_string())?;

    let presigned = client
        .get_object()
        .bucket(&bucket)
        .key(&key)
        .presigned(presigning_config)
        .await
        .map_err(|e| e.to_string())?;

    Ok(presigned.uri().to_string())
}
