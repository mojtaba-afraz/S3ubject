//! Uploads streamed from disk: one request for small files, parts sent in
//! parallel for large ones. Nothing is read into memory whole.

use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicU64;
use std::sync::Arc;
use std::time::Duration;

use aws_sdk_s3::primitives::{ByteStream, Length};
use aws_sdk_s3::types::{CompletedMultipartUpload, CompletedPart};
use tokio::sync::Semaphore;
use tokio::task::JoinSet;
use tokio_util::sync::CancellationToken;

use super::progress::{counted, PartCounter};
use super::retry::with_retry;
use super::EngineConfig;
use crate::{Connection, Error, ErrorKind, Result};

const MIB: u64 = 1024 * 1024;
/// S3's limits: parts per upload, smallest part (but the last), largest object.
pub(crate) const MAX_PARTS: u64 = 10_000;
pub(crate) const MIN_PART_SIZE: u64 = 5 * MIB;
pub(crate) const MAX_OBJECT_SIZE: u64 = 5 * 1024 * 1024 * MIB;

/// The part size for a file: at least `min_part`, and large enough that the
/// file fits in [`MAX_PARTS`] parts. Rounded up to whole MiB.
pub(crate) fn part_size(size: u64, min_part: u64) -> Result<u64> {
    if size > MAX_OBJECT_SIZE {
        return Err(Error::new(
            ErrorKind::Other,
            "The file is larger than 5 TiB, the most S3 can store in one object",
        ));
    }
    let needed = size.div_ceil(MAX_PARTS).div_ceil(MIB) * MIB;
    Ok(needed.max(min_part.max(MIN_PART_SIZE)))
}

/// Part number, offset and length of each part.
pub(crate) fn parts(size: u64, part_size: u64) -> Vec<(i32, u64, u64)> {
    let mut parts = Vec::new();
    let mut offset = 0;
    let mut number = 1;
    while offset < size {
        let len = part_size.min(size - offset);
        parts.push((number, offset, len));
        offset += len;
        number += 1;
    }
    parts
}

/// Content-Type from the file extension of the key.
pub(crate) fn content_type(key: &str) -> String {
    mime_guess::from_path(key)
        .first_or_octet_stream()
        .essence_str()
        .to_owned()
}

/// `len` bytes of the file from `offset`, read as they are sent.
async fn file_body(path: &Path, offset: u64, len: u64) -> Result<ByteStream> {
    ByteStream::read_from()
        .path(path)
        .offset(offset)
        .length(Length::Exact(len))
        .build()
        .await
        .map_err(|e| Error::new(ErrorKind::LocalFile, format!("{}: {e}", path.display())))
}

/// What one upload needs, owned so that parts can run on their own tasks.
#[derive(Clone)]
pub(crate) struct Upload {
    pub conn: Connection,
    pub bucket: String,
    pub key: String,
    pub path: PathBuf,
    pub size: u64,
}

pub(crate) async fn upload(
    job: Upload,
    cfg: Arc<EngineConfig>,
    total: Arc<AtomicU64>,
    token: CancellationToken,
) -> Result<()> {
    if job.size < cfg.multipart_threshold {
        let counter = Arc::new(PartCounter::new(total, job.size));
        with_retry(&cfg, &token, || put_once(&job, counter.clone())).await
    } else {
        multipart(job, cfg, total, token).await
    }
}

async fn put_once(job: &Upload, counter: Arc<PartCounter>) -> Result<()> {
    counter.reset();
    let body = counted(file_body(&job.path, 0, job.size).await?, counter);
    job.conn
        .client()
        .put_object()
        .bucket(&job.bucket)
        .key(&job.key)
        .content_type(content_type(&job.key))
        .content_length(job.size as i64)
        .body(body)
        .send()
        .await?;
    Ok(())
}

async fn multipart(
    job: Upload,
    cfg: Arc<EngineConfig>,
    total: Arc<AtomicU64>,
    token: CancellationToken,
) -> Result<()> {
    let part_len = part_size(job.size, cfg.min_part_size)?;
    let client = job.conn.client();
    let created = with_retry(&cfg, &token, || async {
        Ok(client
            .create_multipart_upload()
            .bucket(&job.bucket)
            .key(&job.key)
            .content_type(content_type(&job.key))
            .send()
            .await?)
    })
    .await?;
    let upload_id = created
        .upload_id()
        .ok_or_else(|| Error::new(ErrorKind::Other, "The server started no multipart upload"))?
        .to_owned();

    let sent = send_parts(&job, &upload_id, part_len, &cfg, &total, &token).await;
    let finished = match sent {
        Ok(parts) => {
            let done = CompletedMultipartUpload::builder()
                .set_parts(Some(parts))
                .build();
            with_retry(&cfg, &token, || async {
                client
                    .complete_multipart_upload()
                    .bucket(&job.bucket)
                    .key(&job.key)
                    .upload_id(&upload_id)
                    .multipart_upload(done.clone())
                    .send()
                    .await?;
                Ok(())
            })
            .await
        }
        Err(e) => Err(e),
    };
    if finished.is_err() {
        abort(&job, &upload_id).await;
    }
    finished
}

/// Sends every part, at most `part_concurrency` at a time, and returns them
/// in order. The first part that fails for good stops the others.
async fn send_parts(
    job: &Upload,
    upload_id: &str,
    part_len: u64,
    cfg: &Arc<EngineConfig>,
    total: &Arc<AtomicU64>,
    token: &CancellationToken,
) -> Result<Vec<CompletedPart>> {
    let slots = Arc::new(Semaphore::new(cfg.part_concurrency.max(1)));
    // Dropping the set (on an early return) stops the parts still running.
    let mut running = JoinSet::new();
    let mut done = Vec::new();
    for (number, offset, len) in parts(job.size, part_len) {
        let slot = tokio::select! {
            biased;
            _ = token.cancelled() => return Err(Error::cancelled()),
            slot = slots.clone().acquire_owned() => slot.expect("the semaphore is never closed"),
        };
        while let Some(part) = running.try_join_next() {
            done.push(joined(part)?);
        }
        let (job, cfg, token) = (job.clone(), cfg.clone(), token.clone());
        let upload_id = upload_id.to_owned();
        let counter = Arc::new(PartCounter::new(total.clone(), len));
        running.spawn(async move {
            let _slot = slot;
            let e_tag = with_retry(&cfg, &token, || {
                send_part(&job, &upload_id, number, offset, len, counter.clone())
            })
            .await?;
            Ok(CompletedPart::builder()
                .part_number(number)
                .e_tag(e_tag)
                .build())
        });
    }
    while let Some(part) = running.join_next().await {
        done.push(joined(part)?);
    }
    done.sort_by_key(|p| p.part_number());
    Ok(done)
}

fn joined(
    part: std::result::Result<Result<CompletedPart>, tokio::task::JoinError>,
) -> Result<CompletedPart> {
    part.map_err(Error::other)?
}

async fn send_part(
    job: &Upload,
    upload_id: &str,
    number: i32,
    offset: u64,
    len: u64,
    counter: Arc<PartCounter>,
) -> Result<String> {
    counter.reset();
    let body = counted(file_body(&job.path, offset, len).await?, counter);
    let sent = job
        .conn
        .client()
        .upload_part()
        .bucket(&job.bucket)
        .key(&job.key)
        .upload_id(upload_id)
        .part_number(number)
        .content_length(len as i64)
        .body(body)
        .send()
        .await?;
    sent.e_tag()
        .map(str::to_owned)
        .ok_or_else(|| Error::new(ErrorKind::Other, format!("No ETag for part {number}")))
}

/// Tells the server to drop the parts already sent. Best effort: the
/// transfer has failed or been cancelled either way.
async fn abort(job: &Upload, upload_id: &str) {
    let request = job
        .conn
        .client()
        .abort_multipart_upload()
        .bucket(&job.bucket)
        .key(&job.key)
        .upload_id(upload_id)
        .send();
    let _ = tokio::time::timeout(Duration::from_secs(10), request).await;
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn part_size_keeps_within_ten_thousand_parts() {
        let min = 8 * MIB;
        assert_eq!(part_size(0, min).unwrap(), min);
        assert_eq!(part_size(64 * MIB, min).unwrap(), min);
        assert_eq!(part_size(100 * 1024 * MIB, min).unwrap(), 11 * MIB);
        let big = part_size(MAX_OBJECT_SIZE, min).unwrap();
        assert!(MAX_OBJECT_SIZE.div_ceil(big) <= MAX_PARTS);
        assert_eq!(big % MIB, 0);
        assert!(part_size(MAX_OBJECT_SIZE + 1, min).is_err());
        assert_eq!(
            part_size(10 * MIB, MIB).unwrap(),
            MIN_PART_SIZE,
            "S3's minimum wins"
        );
    }

    #[test]
    fn parts_cover_the_file_once() {
        let list = parts(12 * MIB + 1, 5 * MIB);
        assert_eq!(
            list,
            vec![
                (1, 0, 5 * MIB),
                (2, 5 * MIB, 5 * MIB),
                (3, 10 * MIB, 2 * MIB + 1)
            ]
        );
        assert!(parts(0, 5 * MIB).is_empty());
    }

    #[test]
    fn content_type_from_the_extension() {
        assert_eq!(content_type("photos/a.JPG"), "image/jpeg");
        assert_eq!(content_type("notes.txt"), "text/plain");
        assert_eq!(content_type("data.unknownext"), "application/octet-stream");
        assert_eq!(content_type("README"), "application/octet-stream");
    }
}
