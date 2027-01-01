//! Counting what a transfer has sent or written, and how fast.

use std::pin::Pin;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Arc;
use std::task::{Context, Poll};
use std::time::Instant;

use aws_sdk_s3::primitives::{ByteStream, SdkBody};
use bytes::Bytes;

/// The bytes one request body has sent, added to the transfer's total.
/// Each new attempt starts again from zero, so a retried request is not
/// counted twice, and a part never counts for more than its length.
pub(crate) struct PartCounter {
    total: Arc<AtomicU64>,
    mine: AtomicU64,
    cap: u64,
}

impl PartCounter {
    pub(crate) fn new(total: Arc<AtomicU64>, cap: u64) -> Self {
        PartCounter {
            total,
            mine: AtomicU64::new(0),
            cap,
        }
    }

    // `mine` may pass the cap; only the part up to it is in the total.
    pub(crate) fn reset(&self) {
        let mine = self.mine.swap(0, Ordering::Relaxed);
        self.total.fetch_sub(mine.min(self.cap), Ordering::Relaxed);
    }

    fn add(&self, n: u64) {
        let before = self.mine.fetch_add(n, Ordering::Relaxed);
        let added = (before + n).min(self.cap) - before.min(self.cap);
        self.total.fetch_add(added, Ordering::Relaxed);
    }
}

/// Wraps a body so that every chunk it hands to the network is counted.
/// It keeps the body retryable: the SDK builds a fresh one for each try.
pub(crate) fn counted(stream: ByteStream, counter: Arc<PartCounter>) -> ByteStream {
    let body = stream.into_inner().map_preserve_contents(move |inner| {
        counter.reset();
        SdkBody::from_body_1_x(CountingBody {
            inner,
            counter: counter.clone(),
        })
    });
    ByteStream::new(body)
}

struct CountingBody {
    inner: SdkBody,
    counter: Arc<PartCounter>,
}

impl http_body::Body for CountingBody {
    type Data = Bytes;
    type Error = aws_smithy_types::body::Error;

    fn poll_frame(
        mut self: Pin<&mut Self>,
        cx: &mut Context<'_>,
    ) -> Poll<Option<Result<http_body::Frame<Bytes>, Self::Error>>> {
        let polled = Pin::new(&mut self.inner).poll_frame(cx);
        if let Poll::Ready(Some(Ok(frame))) = &polled {
            if let Some(data) = frame.data_ref() {
                self.counter.add(data.len() as u64);
            }
        }
        polled
    }

    fn is_end_stream(&self) -> bool {
        http_body::Body::is_end_stream(&self.inner)
    }

    fn size_hint(&self) -> http_body::SizeHint {
        http_body::Body::size_hint(&self.inner)
    }
}

/// Bytes per second, smoothed over about three seconds so the number the
/// user reads does not jump with every sample.
#[derive(Debug, Default)]
pub(crate) struct Speed {
    last: Option<(Instant, u64)>,
    rate: Option<f64>,
}

const SMOOTHING_SECONDS: f64 = 3.0;

impl Speed {
    pub(crate) fn sample(&mut self, bytes: u64, now: Instant) -> f64 {
        if let Some((then, before)) = self.last {
            let dt = now.duration_since(then).as_secs_f64();
            if dt > 0.0 {
                let now_rate = bytes.saturating_sub(before) as f64 / dt;
                let weight = 1.0 - (-dt / SMOOTHING_SECONDS).exp();
                self.rate = Some(match self.rate {
                    Some(rate) => rate + (now_rate - rate) * weight,
                    None => now_rate,
                });
            }
        }
        self.last = Some((now, bytes));
        self.rate.unwrap_or(0.0)
    }
}

/// Seconds left at this speed; `None` while nothing is moving.
pub(crate) fn eta_seconds(done: u64, total: u64, rate: f64) -> Option<u64> {
    if rate < 1.0 {
        return None;
    }
    Some((total.saturating_sub(done) as f64 / rate).ceil() as u64)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    #[test]
    fn a_retried_part_is_counted_once() {
        let total = Arc::new(AtomicU64::new(0));
        let part = PartCounter::new(total.clone(), 100);
        part.add(60);
        part.reset();
        part.add(70);
        part.add(70);
        assert_eq!(total.load(Ordering::Relaxed), 100, "capped at the length");

        let other = PartCounter::new(total.clone(), 50);
        other.add(20);
        assert_eq!(total.load(Ordering::Relaxed), 120);
    }

    #[test]
    fn speed_settles_on_a_steady_rate() {
        let start = Instant::now();
        let mut speed = Speed::default();
        assert_eq!(speed.sample(0, start), 0.0);
        let mut rate = 0.0;
        for i in 1..=40u64 {
            rate = speed.sample(i * 250, start + Duration::from_millis(i * 250));
        }
        assert!((rate - 1000.0).abs() < 1.0, "{rate}");
    }

    #[test]
    fn eta_needs_a_speed() {
        assert_eq!(eta_seconds(0, 1000, 0.0), None);
        assert_eq!(eta_seconds(500, 1000, 100.0), Some(5));
        assert_eq!(eta_seconds(1000, 1000, 100.0), Some(0));
    }
}
