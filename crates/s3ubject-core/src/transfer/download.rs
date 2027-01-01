//! Downloads streamed to disk. The object is written to a temporary file
//! next to its destination and renamed when complete, so a cancelled or
//! failed download never leaves a partial file under the real name. After
//! a dropped connection it continues from the last byte written.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;

use aws_sdk_s3::error::ProvideErrorMetadata;
use tokio::io::AsyncWriteExt;
use tokio_util::sync::CancellationToken;

use super::retry::pause;
use super::EngineConfig;
use crate::{Connection, Error, ErrorKind, Result};

/// The name of the temporary file while `dest` downloads.
pub(crate) fn temp_path(dest: &Path) -> PathBuf {
    let mut name = dest.file_name().unwrap_or_default().to_os_string();
    name.push(".s3ubject-download");
    dest.with_file_name(name)
}

pub(crate) struct Download {
    pub conn: Connection,
    pub bucket: String,
    pub key: String,
    pub dest: PathBuf,
}

pub(crate) async fn download(
    job: Download,
    cfg: Arc<EngineConfig>,
    written: Arc<AtomicU64>,
    token: CancellationToken,
) -> Result<()> {
    let temp = temp_path(&job.dest);
    let result = run(&job, &temp, &cfg, &written, &token).await;
    match result {
        Ok(()) => tokio::fs::rename(&temp, &job.dest)
            .await
            .map_err(|e| Error::local(&job.dest, e)),
        Err(e) => {
            let _ = tokio::fs::remove_file(&temp).await;
            Err(e)
        }
    }
}

/// How one request ended: the whole object is on disk, or it should be
/// asked for again (from where it stopped, or from the start).
enum Attempt {
    Complete,
    Retry(Error),
    Restart,
}

async fn run(
    job: &Download,
    temp: &Path,
    cfg: &EngineConfig,
    written: &AtomicU64,
    token: &CancellationToken,
) -> Result<()> {
    if let Some(dir) = job.dest.parent() {
        tokio::fs::create_dir_all(dir)
            .await
            .map_err(|e| Error::local(dir, e))?;
    }
    let mut state = State::default();
    written.store(0, Ordering::Relaxed);
    let mut failures = 0;
    loop {
        let before = state.written;
        let attempt = tokio::select! {
            biased;
            _ = token.cancelled() => return Err(Error::cancelled()),
            a = fetch(job, temp, &mut state, written) => a?,
        };
        match attempt {
            Attempt::Complete => return Ok(()),
            Attempt::Restart => {
                state = State::default();
                written.store(0, Ordering::Relaxed);
            }
            Attempt::Retry(e) => {
                // Tries count only while nothing arrives.
                if state.written > before {
                    failures = 0;
                }
                failures += 1;
                if failures >= cfg.max_attempts {
                    return Err(e);
                }
                pause(cfg, failures, token).await?;
            }
        }
    }
}

#[derive(Default)]
struct State {
    written: u64,
    /// Set after the first answer, so that the rest is asked only of the
    /// same version of the object.
    e_tag: Option<String>,
    size: Option<u64>,
}

async fn fetch(
    job: &Download,
    temp: &Path,
    state: &mut State,
    written: &AtomicU64,
) -> Result<Attempt> {
    let resuming = state.written > 0;
    let mut request = job
        .conn
        .client()
        .get_object()
        .bucket(&job.bucket)
        .key(&job.key);
    if resuming {
        request = request
            .range(format!("bytes={}-", state.written))
            .set_if_match(state.e_tag.clone());
    }
    let response = match request.send().await {
        Ok(r) => r,
        Err(err) => {
            let changed = err.raw_response().map(|r| r.status().as_u16()) == Some(412)
                || err.code() == Some("PreconditionFailed");
            if resuming && changed {
                return Ok(Attempt::Restart);
            }
            let err = Error::from(err);
            return if err.is_transient() {
                Ok(Attempt::Retry(err))
            } else {
                Err(err)
            };
        }
    };
    // A server that ignores Range sends the whole object again.
    if resuming && response.content_range().is_none() {
        return Ok(Attempt::Restart);
    }
    if !resuming {
        state.e_tag = response.e_tag().map(str::to_owned);
        state.size = response.content_length().map(|n| n.max(0) as u64);
    }

    let file = tokio::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(resuming)
        .truncate(!resuming)
        .open(temp)
        .await
        .map_err(|e| Error::local(temp, e))?;
    let mut file = tokio::io::BufWriter::with_capacity(1024 * 1024, file);
    let mut body = response.body;
    let mut failed = None;
    loop {
        match body.next().await {
            None => break,
            Some(Ok(bytes)) => {
                file.write_all(&bytes)
                    .await
                    .map_err(|e| Error::local(temp, e))?;
                state.written += bytes.len() as u64;
                written.store(state.written, Ordering::Relaxed);
            }
            Some(Err(e)) => {
                failed = Some(Error::new(
                    ErrorKind::Unreachable,
                    aws_sdk_s3::error::DisplayErrorContext(e).to_string(),
                ));
                break;
            }
        }
    }
    // Keep what arrived, so a retry can continue after it.
    file.flush().await.map_err(|e| Error::local(temp, e))?;
    if let Some(e) = failed {
        return Ok(Attempt::Retry(e));
    }
    // The size of the whole object, from the first answer.
    match state.size {
        Some(size) if state.written != size => Ok(Attempt::Retry(Error::new(
            ErrorKind::Unreachable,
            format!("The download ended after {} of {size} bytes", state.written),
        ))),
        _ => {
            file.into_inner()
                .sync_all()
                .await
                .map_err(|e| Error::local(temp, e))?;
            Ok(Attempt::Complete)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn temp_file_sits_next_to_the_destination() {
        assert_eq!(
            temp_path(Path::new("/tmp/out/photo.jpg")),
            PathBuf::from("/tmp/out/photo.jpg.s3ubject-download")
        );
    }
}
