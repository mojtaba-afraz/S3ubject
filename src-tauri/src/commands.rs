use serde::{Deserialize, Serialize};
use aws_sdk_s3::Client;
use aws_config::BehaviorVersion;

#[derive(Debug, Serialize, Deserialize)]
pub struct S3ConnectionConfig {
    pub name: String,
    pub access_key: String,
    pub secret_key: String,
    pub region: String,
    pub endpoint: Option<String>,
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

async fn build_client(config: &S3ConnectionConfig) -> anyhow::Result<Client> {
    let credentials = aws_sdk_s3::config::Credentials::new(
        &config.access_key,
        &config.secret_key,
        None,
        None,
        "s3ubject",
    );

    let mut builder = aws_config::defaults(BehaviorVersion::latest())
        .credentials_provider(credentials)
        .region(aws_config::Region::new(config.region.clone()));

    if let Some(endpoint) = &config.endpoint {
        let url = if endpoint.starts_with("http://") || endpoint.starts_with("https://") {
            endpoint.clone()
        } else {
            format!("https://{endpoint}")
        };
        builder = builder.endpoint_url(url);
    }

    let sdk_config = builder.load().await;
    let s3_config = aws_sdk_s3::Config::new(&sdk_config)
        .to_builder()
        .force_path_style(config.endpoint.is_some())
        .build();

    Ok(Client::from_conf(s3_config))
}

#[tauri::command]
pub async fn test_connection(config: S3ConnectionConfig) -> Result<bool, String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;
    client
        .list_buckets()
        .send()
        .await
        .map(|_| true)
        .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn list_buckets(config: S3ConnectionConfig) -> Result<Vec<BucketInfo>, String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;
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

#[tauri::command]
pub async fn list_objects(
    config: S3ConnectionConfig,
    bucket: String,
    prefix: Option<String>,
    continuation_token: Option<String>,
) -> Result<ListObjectsResult, String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;

    let mut req = client
        .list_objects_v2()
        .bucket(&bucket)
        .delimiter("/");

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
    config: S3ConnectionConfig,
    bucket: String,
    key: String,
    file_path: String,
) -> Result<String, String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;
    let body = tokio::fs::read(&file_path).await.map_err(|e| e.to_string())?;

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
    config: S3ConnectionConfig,
    bucket: String,
    key: String,
) -> Result<(), String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;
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
pub async fn create_bucket(config: S3ConnectionConfig, name: String) -> Result<(), String> {
    use aws_sdk_s3::types::{BucketLocationConstraint, CreateBucketConfiguration};

    let client = build_client(&config).await.map_err(|e| e.to_string())?;
    let mut req = client.create_bucket().bucket(&name);

    // AWS S3 needs LocationConstraint for every region except us-east-1.
    // Skip for S3-compatible services (they use a custom endpoint).
    if config.endpoint.is_none() && config.region != "us-east-1" {
        let constraint = BucketLocationConstraint::from(config.region.as_str());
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
    config: S3ConnectionConfig,
    bucket: String,
    key: String,
) -> Result<(), String> {
    let client = build_client(&config).await.map_err(|e| e.to_string())?;
    // S3 "folders" are zero-byte objects whose key ends with a slash.
    let folder_key = if key.ends_with('/') { key } else { format!("{key}/") };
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
    config: S3ConnectionConfig,
    bucket: String,
    key: String,
    expires_in_seconds: u64,
) -> Result<String, String> {
    use aws_sdk_s3::presigning::PresigningConfig;
    use std::time::Duration;

    let client = build_client(&config).await.map_err(|e| e.to_string())?;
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
