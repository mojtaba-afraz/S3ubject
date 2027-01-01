//! Errors with a kind the UI can act on, sent to the frontend as
//! `{ kind, message }`. The kind comes from the S3 error code or HTTP status
//! where the server gives one, and from the kind of transport failure
//! otherwise; the message keeps the full text for "Details".

use aws_sdk_s3::config::http::HttpResponse;
use aws_sdk_s3::error::{ProvideErrorMetadata, SdkError};
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub enum ErrorKind {
    /// The access key is unknown, or the secret does not match it.
    InvalidCredentials,
    /// The keys work but may not do this.
    AccessDenied,
    NoSuchBucket,
    NoSuchKey,
    /// A 404 with no S3 code: often a wrong endpoint path.
    NotFound,
    /// The bucket name is taken, by someone else or by you.
    BucketTaken,
    InvalidBucketName,
    BucketNotEmpty,
    /// No answer: DNS, refused connection, timeout, offline.
    Unreachable,
    /// The TLS handshake or certificate failed.
    Tls,
    /// The server does not offer this operation.
    NotSupported,
    /// The server is overloaded or failed for a moment (5xx, SlowDown):
    /// trying again later may work.
    ServerBusy,
    /// The user stopped it.
    Cancelled,
    /// A local file or folder could not be read or written.
    LocalFile,
    /// An object name that cannot be saved safely on this computer, such
    /// as one with `..` in it.
    UnsafeName,
    /// No keys are saved for the connection.
    NoKeys,
    /// The system keychain could not be reached.
    Keychain,
    Other,
}

#[derive(Debug, Clone, thiserror::Error, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
// Not "Error" in TypeScript, where that would hide the built-in Error. The
// name is not part of the JSON.
#[serde(rename = "CommandError")]
#[error("{message}")]
pub struct Error {
    pub kind: ErrorKind,
    /// The full error text, including the S3 error code.
    pub message: String,
}

pub type Result<T> = std::result::Result<T, Error>;

impl Error {
    pub fn new(kind: ErrorKind, message: impl Into<String>) -> Self {
        Error {
            kind,
            message: message.into(),
        }
    }

    pub fn cancelled() -> Self {
        Error::new(ErrorKind::Cancelled, "Cancelled")
    }

    /// A local file or folder problem, with the path in the message.
    pub fn local(path: &std::path::Path, err: std::io::Error) -> Self {
        Error::new(ErrorKind::LocalFile, format!("{}: {err}", path.display()))
    }

    /// Worth another try: the network or the server failed for a moment.
    pub fn is_transient(&self) -> bool {
        matches!(self.kind, ErrorKind::Unreachable | ErrorKind::ServerBusy)
    }

    pub fn other(err: impl std::error::Error) -> Self {
        Error::new(
            ErrorKind::Other,
            aws_sdk_s3::error::DisplayErrorContext(err).to_string(),
        )
    }
}

impl<E> From<SdkError<E, HttpResponse>> for Error
where
    E: ProvideErrorMetadata + std::error::Error + 'static,
{
    fn from(err: SdkError<E, HttpResponse>) -> Self {
        let kind = match &err {
            SdkError::ServiceError(e) => from_response(e.err().code(), status(e.raw())),
            SdkError::ResponseError(e) => from_response(None, status(e.raw())),
            SdkError::TimeoutError(_) => ErrorKind::Unreachable,
            SdkError::DispatchFailure(e) => {
                // The connector says whether it was I/O or a timeout, not
                // whether TLS failed, so that one is read from the cause.
                if chain_mentions(&err, &["certificate", "tls", "ssl", "handshake"]) {
                    ErrorKind::Tls
                } else if e.is_io() || e.is_timeout() || e.is_other() {
                    ErrorKind::Unreachable
                } else {
                    ErrorKind::Other
                }
            }
            _ => ErrorKind::Other,
        };
        Error::new(
            kind,
            aws_sdk_s3::error::DisplayErrorContext(&err).to_string(),
        )
    }
}

fn status(raw: &HttpResponse) -> Option<u16> {
    Some(raw.status().as_u16())
}

/// The kind for an answer from the server: its S3 code first, the HTTP
/// status when there is no code (HEAD responses have no body).
pub(crate) fn from_response(code: Option<&str>, status: Option<u16>) -> ErrorKind {
    match code {
        Some(
            "InvalidAccessKeyId"
            | "SignatureDoesNotMatch"
            | "InvalidToken"
            | "ExpiredToken"
            | "AuthorizationHeaderMalformed",
        ) => ErrorKind::InvalidCredentials,
        Some("AccessDenied" | "AllAccessDisabled" | "Forbidden") => ErrorKind::AccessDenied,
        Some("NoSuchBucket") => ErrorKind::NoSuchBucket,
        Some("NoSuchKey") => ErrorKind::NoSuchKey,
        Some("NotFound") => ErrorKind::NotFound,
        Some("BucketAlreadyExists" | "BucketAlreadyOwnedByYou") => ErrorKind::BucketTaken,
        Some("InvalidBucketName") => ErrorKind::InvalidBucketName,
        Some("BucketNotEmpty") => ErrorKind::BucketNotEmpty,
        Some("NotImplemented" | "MethodNotAllowed") => ErrorKind::NotSupported,
        Some("SlowDown" | "RequestTimeout" | "InternalError" | "ServiceUnavailable") => {
            ErrorKind::ServerBusy
        }
        _ => match status {
            Some(401 | 403) => ErrorKind::AccessDenied,
            Some(404) => ErrorKind::NotFound,
            Some(405 | 501) => ErrorKind::NotSupported,
            Some(429 | 500..=599) => ErrorKind::ServerBusy,
            _ => ErrorKind::Other,
        },
    }
}

fn chain_mentions(err: &dyn std::error::Error, words: &[&str]) -> bool {
    let mut next = Some(err);
    while let Some(e) = next {
        let text = e.to_string().to_lowercase();
        if words.iter().any(|w| text.contains(w)) {
            return true;
        }
        next = e.source();
    }
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn code_wins_over_status() {
        assert_eq!(
            from_response(Some("NoSuchBucket"), Some(404)),
            ErrorKind::NoSuchBucket
        );
        assert_eq!(
            from_response(Some("SignatureDoesNotMatch"), Some(403)),
            ErrorKind::InvalidCredentials
        );
        assert_eq!(
            from_response(Some("AccessDenied"), Some(403)),
            ErrorKind::AccessDenied
        );
    }

    #[test]
    fn status_when_there_is_no_code() {
        assert_eq!(from_response(None, Some(403)), ErrorKind::AccessDenied);
        assert_eq!(from_response(None, Some(404)), ErrorKind::NotFound);
        assert_eq!(from_response(None, Some(501)), ErrorKind::NotSupported);
        assert_eq!(from_response(None, Some(503)), ErrorKind::ServerBusy);
        assert_eq!(from_response(None, Some(429)), ErrorKind::ServerBusy);
        assert_eq!(from_response(None, Some(400)), ErrorKind::Other);
    }

    #[test]
    fn busy_servers_are_worth_a_retry() {
        assert_eq!(
            from_response(Some("SlowDown"), Some(503)),
            ErrorKind::ServerBusy
        );
        assert!(Error::new(ErrorKind::ServerBusy, "").is_transient());
        assert!(Error::new(ErrorKind::Unreachable, "").is_transient());
        assert!(!Error::new(ErrorKind::AccessDenied, "").is_transient());
        assert!(!Error::cancelled().is_transient());
    }

    #[test]
    fn serializes_for_the_frontend() {
        let json = serde_json::to_value(Error::new(ErrorKind::NoKeys, "No saved keys")).unwrap();
        assert_eq!(
            json,
            serde_json::json!({ "kind": "NoKeys", "message": "No saved keys" })
        );
    }
}
