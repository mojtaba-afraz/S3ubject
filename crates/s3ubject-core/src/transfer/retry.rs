//! Trying again after the network or the server failed for a moment.

use std::collections::hash_map::RandomState;
use std::future::Future;
use std::hash::{BuildHasher, Hasher};
use std::time::Duration;

use tokio_util::sync::CancellationToken;

use super::EngineConfig;
use crate::{Error, Result};

/// How long to wait before attempt `attempt + 1`: doubling from the base
/// up to the cap, then a random half to full of that, so many transfers
/// that failed together do not all come back at the same moment.
pub(crate) fn backoff(attempt: u32, base: Duration, max: Duration) -> Duration {
    let doubled = base.saturating_mul(1u32 << attempt.saturating_sub(1).min(16));
    let capped = doubled.min(max);
    let random = RandomState::new().build_hasher().finish();
    let share = 0.5 + (random % 1000) as f64 / 2000.0;
    capped.mul_f64(share)
}

/// Waits before the next try. Fails at once when the transfer is cancelled.
pub(crate) async fn pause(
    cfg: &EngineConfig,
    attempt: u32,
    token: &CancellationToken,
) -> Result<()> {
    let wait = backoff(attempt, cfg.base_backoff, cfg.max_backoff);
    tokio::select! {
        biased;
        _ = token.cancelled() => Err(Error::cancelled()),
        _ = tokio::time::sleep(wait) => Ok(()),
    }
}

/// Runs `attempt` until it succeeds, fails for good, or runs out of tries.
/// Only transient errors are tried again.
pub(crate) async fn with_retry<T, F, Fut>(
    cfg: &EngineConfig,
    token: &CancellationToken,
    mut attempt: F,
) -> Result<T>
where
    F: FnMut() -> Fut,
    Fut: Future<Output = Result<T>>,
{
    let mut tries = 1;
    loop {
        let result = tokio::select! {
            biased;
            _ = token.cancelled() => return Err(Error::cancelled()),
            r = attempt() => r,
        };
        match result {
            Err(e) if e.is_transient() && tries < cfg.max_attempts => {
                pause(cfg, tries, token).await?;
                tries += 1;
            }
            other => return other,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ErrorKind;
    use std::sync::atomic::{AtomicU32, Ordering};

    #[test]
    fn backoff_doubles_up_to_the_cap() {
        let base = Duration::from_secs(1);
        let max = Duration::from_secs(30);
        for _ in 0..50 {
            let first = backoff(1, base, max);
            assert!(first >= Duration::from_millis(500) && first <= base);
            let third = backoff(3, base, max);
            assert!(third >= Duration::from_secs(2) && third <= Duration::from_secs(4));
            assert!(backoff(30, base, max) <= max);
        }
    }

    fn quick() -> EngineConfig {
        EngineConfig {
            base_backoff: Duration::from_millis(1),
            max_backoff: Duration::from_millis(2),
            max_attempts: 3,
            ..EngineConfig::default()
        }
    }

    #[tokio::test]
    async fn transient_errors_are_tried_again() {
        let calls = AtomicU32::new(0);
        let token = CancellationToken::new();
        let result = with_retry(&quick(), &token, || async {
            match calls.fetch_add(1, Ordering::Relaxed) {
                0 | 1 => Err(Error::new(ErrorKind::Unreachable, "offline")),
                _ => Ok(7),
            }
        })
        .await;
        assert_eq!(result.unwrap(), 7);
        assert_eq!(calls.load(Ordering::Relaxed), 3);
    }

    #[tokio::test]
    async fn gives_up_after_the_last_try_and_on_lasting_errors() {
        let token = CancellationToken::new();
        let calls = AtomicU32::new(0);
        let err = with_retry(&quick(), &token, || async {
            calls.fetch_add(1, Ordering::Relaxed);
            Err::<(), _>(Error::new(ErrorKind::ServerBusy, "503"))
        })
        .await
        .unwrap_err();
        assert_eq!(
            (err.kind, calls.load(Ordering::Relaxed)),
            (ErrorKind::ServerBusy, 3)
        );

        let calls = AtomicU32::new(0);
        let err = with_retry(&quick(), &token, || async {
            calls.fetch_add(1, Ordering::Relaxed);
            Err::<(), _>(Error::new(ErrorKind::AccessDenied, "no"))
        })
        .await
        .unwrap_err();
        assert_eq!(
            (err.kind, calls.load(Ordering::Relaxed)),
            (ErrorKind::AccessDenied, 1)
        );
    }

    #[tokio::test]
    async fn cancelling_stops_the_wait() {
        let token = CancellationToken::new();
        token.cancel();
        let err = with_retry(&quick(), &token, || async { Ok(()) })
            .await
            .unwrap_err();
        assert_eq!(err.kind, ErrorKind::Cancelled);
    }
}
