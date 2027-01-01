//! Buckets and objects: listing, upload, delete, folders, links, previews
//! and usage counts.

use std::collections::HashMap;
use std::path::Path;
use std::time::Duration;

use aws_sdk_s3::presigning::PresigningConfig;
use aws_sdk_s3::primitives::ByteStream;
use aws_sdk_s3::types::{BucketLocationConstraint, CreateBucketConfiguration};
use serde::{Deserialize, Serialize};

use crate::{Connection, Error, Result};

#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct BucketInfo {
    pub name: String,
    pub creation_date: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ObjectInfo {
    pub key: String,
    pub size: u64,
    pub last_modified: Option<String>,
    pub e_tag: Option<String>,
    pub storage_class: Option<String>,
}

/// One page of a folder: its files and its subfolders.
#[derive(Debug, Serialize, Deserialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ListObjectsResult {
    pub objects: Vec<ObjectInfo>,
    /// Subfolder prefixes, each ending in `/`.
    pub prefixes: Vec<String>,
    /// Set while there is another page.
    pub continuation_token: Option<String>,
}

/// Objects and bytes counted by a usage scan.
#[derive(Debug, Default, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct UsageEntry {
    pub objects: u64,
    pub bytes: u64,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct LargeObject {
    pub key: String,
    pub size: u64,
}

/// Totals for one stretch of a bucket. The caller adds the stretches up,
/// so a scan can show progress and be stopped at any point.
#[derive(Debug, Default, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct UsagePart {
    pub objects: u64,
    pub bytes: u64,
    /// By lower-case file extension ("" for none).
    pub by_ext: HashMap<String, UsageEntry>,
    /// By top-level folder ("" for files at the bucket root).
    pub by_folder: HashMap<String, UsageEntry>,
    /// The biggest objects seen in this stretch.
    pub largest: Vec<LargeObject>,
    /// Set while there is more to scan.
    pub continuation_token: Option<String>,
}

#[derive(Debug, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct TextPreview {
    pub text: String,
    /// The object is longer than what was read.
    pub truncated: bool,
}

const LARGEST_KEPT: usize = 8;

/// The longest text preview, whatever the caller asks for.
pub const MAX_PREVIEW_BYTES: u64 = 1024 * 1024;

impl Connection {
    pub async fn list_buckets(&self) -> Result<Vec<BucketInfo>> {
        let response = self.client.list_buckets().send().await?;
        Ok(response
            .buckets()
            .iter()
            .map(|b| BucketInfo {
                name: b.name().unwrap_or_default().to_string(),
                creation_date: b.creation_date().map(|d| d.to_string()),
            })
            .collect())
    }

    /// One page of the folder at `prefix` ("" or `None` for the bucket root).
    pub async fn list_objects(
        &self,
        bucket: &str,
        prefix: Option<&str>,
        continuation_token: Option<&str>,
    ) -> Result<ListObjectsResult> {
        let response = self
            .client
            .list_objects_v2()
            .bucket(bucket)
            .delimiter("/")
            .set_prefix(prefix.map(str::to_owned))
            .set_continuation_token(continuation_token.map(str::to_owned))
            .send()
            .await?;

        let objects = response
            .contents()
            .iter()
            .map(|o| ObjectInfo {
                key: o.key().unwrap_or_default().to_string(),
                size: o.size().unwrap_or(0).max(0) as u64,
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

    /// Every object under `prefix`, all folders included, page by page.
    pub async fn list_all(&self, bucket: &str, prefix: &str) -> Result<Vec<ObjectInfo>> {
        let mut objects = Vec::new();
        let mut token = None;
        loop {
            let response = self
                .client
                .list_objects_v2()
                .bucket(bucket)
                .prefix(prefix)
                .set_continuation_token(token.take())
                .send()
                .await?;
            objects.extend(response.contents().iter().map(|o| ObjectInfo {
                key: o.key().unwrap_or_default().to_string(),
                size: o.size().unwrap_or(0).max(0) as u64,
                last_modified: o.last_modified().map(|d| d.to_string()),
                e_tag: o.e_tag().map(|s| s.to_string()),
                storage_class: o.storage_class().map(|s| s.as_str().to_string()),
            }));
            token = response.next_continuation_token().map(|s| s.to_string());
            if token.is_none() {
                return Ok(objects);
            }
        }
    }

    /// Uploads a local file in one request, read from disk as it is sent.
    /// For progress, cancelling, retries and large files, use the
    /// [`TransferEngine`](crate::TransferEngine).
    pub async fn upload_file(&self, bucket: &str, key: &str, path: &Path) -> Result<()> {
        let body = ByteStream::from_path(path).await.map_err(|e| {
            Error::new(
                crate::ErrorKind::LocalFile,
                format!("{}: {e}", path.display()),
            )
        })?;
        self.client
            .put_object()
            .bucket(bucket)
            .key(key)
            .content_type(crate::transfer::content_type(key))
            .body(body)
            .send()
            .await?;
        Ok(())
    }

    pub async fn upload_bytes(&self, bucket: &str, key: &str, body: Vec<u8>) -> Result<()> {
        self.client
            .put_object()
            .bucket(bucket)
            .key(key)
            .body(body.into())
            .send()
            .await?;
        Ok(())
    }

    pub async fn delete_object(&self, bucket: &str, key: &str) -> Result<()> {
        self.client
            .delete_object()
            .bucket(bucket)
            .key(key)
            .send()
            .await?;
        Ok(())
    }

    pub async fn create_bucket(&self, name: &str) -> Result<()> {
        let mut req = self.client.create_bucket().bucket(name);

        // AWS S3 needs LocationConstraint for every region except us-east-1.
        // S3-compatible services (custom endpoint) do not.
        let region = &self.settings.region;
        if self.settings.endpoint.is_none() && region != "us-east-1" {
            let cfg = CreateBucketConfiguration::builder()
                .location_constraint(BucketLocationConstraint::from(region.as_str()))
                .build();
            req = req.create_bucket_configuration(cfg);
        }

        req.send().await?;
        Ok(())
    }

    /// S3 "folders" are zero-byte objects whose key ends with a slash.
    pub async fn create_folder(&self, bucket: &str, key: &str) -> Result<()> {
        let folder_key = if key.ends_with('/') {
            key.to_owned()
        } else {
            format!("{key}/")
        };
        self.client
            .put_object()
            .bucket(bucket)
            .key(folder_key)
            .content_length(0)
            .body(ByteStream::from_static(b""))
            .send()
            .await?;
        Ok(())
    }

    /// A link that downloads the object without keys, until it expires.
    pub async fn presigned_get_url(
        &self,
        bucket: &str,
        key: &str,
        expires_in: Duration,
    ) -> Result<String> {
        let config = PresigningConfig::expires_in(expires_in).map_err(Error::other)?;
        let presigned = self
            .client
            .get_object()
            .bucket(bucket)
            .key(key)
            .presigned(config)
            .await?;
        Ok(presigned.uri().to_string())
    }

    /// Counts up to `max_pages` pages (1000 objects each) of a bucket, all
    /// folders included, and returns only totals.
    pub async fn scan_usage(
        &self,
        bucket: &str,
        continuation_token: Option<String>,
        max_pages: u32,
    ) -> Result<UsagePart> {
        let mut part = UsagePart::default();
        let mut token = continuation_token;
        for _ in 0..max_pages.max(1) {
            let response = self
                .client
                .list_objects_v2()
                .bucket(bucket)
                .set_continuation_token(token.take())
                .send()
                .await?;
            for o in response.contents() {
                part.add(
                    o.key().unwrap_or_default(),
                    o.size().unwrap_or(0).max(0) as u64,
                );
            }
            token = response.next_continuation_token().map(|s| s.to_string());
            if token.is_none() {
                break;
            }
        }
        part.continuation_token = token;
        Ok(part)
    }

    /// Whether each key already exists, asked of the server (HEAD). `None`
    /// means it could not be checked (e.g. no permission to read it).
    pub async fn objects_exist(&self, bucket: &str, keys: &[String]) -> Vec<Option<bool>> {
        let mut found = Vec::with_capacity(keys.len());
        for key in keys {
            let result = self
                .client
                .head_object()
                .bucket(bucket)
                .key(key)
                .send()
                .await;
            found.push(match result {
                Ok(_) => Some(true),
                Err(err) if err.as_service_error().is_some_and(|e| e.is_not_found()) => Some(false),
                Err(_) => None,
            });
        }
        found
    }

    /// The first `max_bytes` of an object (at most [`MAX_PREVIEW_BYTES`]) as text.
    pub async fn preview_text(
        &self,
        bucket: &str,
        key: &str,
        max_bytes: u64,
    ) -> Result<TextPreview> {
        let max_bytes = max_bytes.clamp(1, MAX_PREVIEW_BYTES);
        let response = self
            .client
            .get_object()
            .bucket(bucket)
            .key(key)
            .range(format!("bytes=0-{}", max_bytes - 1))
            .send()
            .await?;
        let total = response
            .content_range()
            .and_then(|r| r.rsplit('/').next())
            .and_then(|n| n.parse::<u64>().ok());
        let bytes = response
            .body
            .collect()
            .await
            .map_err(Error::other)?
            .into_bytes();
        let truncated = total.map_or(bytes.len() as u64 >= max_bytes, |t| t > bytes.len() as u64);
        Ok(TextPreview {
            text: String::from_utf8_lossy(&bytes).into_owned(),
            truncated,
        })
    }
}

impl UsagePart {
    fn add(&mut self, key: &str, size: u64) {
        // "folder/" placeholders hold nothing.
        if key.ends_with('/') && size == 0 {
            return;
        }
        self.objects += 1;
        self.bytes += size;

        let name = key.rsplit('/').next().unwrap_or(key);
        let ext = match name.rfind('.') {
            Some(i) if i > 0 => name[i + 1..].to_lowercase(),
            _ => String::new(),
        };
        let e = self.by_ext.entry(ext).or_default();
        e.objects += 1;
        e.bytes += size;

        let folder = key
            .split_once('/')
            .map(|(f, _)| f.to_string())
            .unwrap_or_default();
        let f = self.by_folder.entry(folder).or_default();
        f.objects += 1;
        f.bytes += size;

        if self.largest.len() < LARGEST_KEPT || self.largest.last().is_some_and(|l| size > l.size) {
            self.largest.push(LargeObject {
                key: key.to_string(),
                size,
            });
            self.largest.sort_by_key(|l| std::cmp::Reverse(l.size));
            self.largest.truncate(LARGEST_KEPT);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn usage_groups_by_extension_and_top_folder() {
        let mut part = UsagePart::default();
        part.add("photos/", 0);
        part.add("photos/2026/a.JPG", 300);
        part.add("photos/b.jpg", 200);
        part.add("notes", 10);
        part.add(".env", 5);
        assert_eq!((part.objects, part.bytes), (4, 515));
        assert_eq!(part.by_ext["jpg"].bytes, 500);
        assert_eq!(
            part.by_ext[""].objects, 2,
            "no extension, and a leading dot is not one"
        );
        assert_eq!(part.by_folder["photos"].objects, 2);
        assert_eq!(part.by_folder[""].bytes, 15);
        assert_eq!(part.largest[0].key, "photos/2026/a.JPG");
    }

    #[test]
    fn usage_keeps_only_the_largest() {
        let mut part = UsagePart::default();
        for i in 0..20u64 {
            part.add(&format!("f{i}"), i);
        }
        let sizes: Vec<u64> = part.largest.iter().map(|l| l.size).collect();
        assert_eq!(sizes, vec![19, 18, 17, 16, 15, 14, 13, 12]);
    }
}
