//! How big a storage server is. S3 itself has no call for this, so it is
//! read from MinIO's admin API (`/minio/admin/v3/info`) when the server and
//! the keys allow it. Anything else (another provider, keys without admin
//! rights, a provider that blocks the admin path) gives `None`, and the app
//! falls back to the plan size typed into the connection.

use std::time::{Duration, SystemTime};

use aws_sigv4::http_request::{
    sign, PayloadChecksumKind, SignableBody, SignableRequest, SigningSettings,
};
use aws_sigv4::sign::v4;
use serde::Serialize;
use serde_json::Value;

use crate::Connection;

#[derive(Debug, Serialize, PartialEq)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct ServerCapacity {
    /// Usable bytes on the server's drives.
    pub total: u64,
    /// Free usable bytes. The disk can also hold things other than objects.
    pub free: u64,
}

const INFO_PATH: &str = "/minio/admin/v3/info";

impl Connection {
    /// Asks a MinIO server for its drive space. Never an error: `None`
    /// means the server did not say.
    pub async fn server_capacity(&self) -> Option<ServerCapacity> {
        let base = self.settings.endpoint_url()?;
        let url = format!("{}{INFO_PATH}", base.trim_end_matches('/'));

        let identity = aws_credential_types::Credentials::new(
            &self.keys.access_key,
            &self.keys.secret_key,
            None,
            None,
            "s3ubject",
        )
        .into();
        let mut settings = SigningSettings::default();
        // MinIO, like S3, wants the body hash as a header.
        settings.payload_checksum_kind = PayloadChecksumKind::XAmzSha256;
        let params: aws_sigv4::http_request::SigningParams = v4::SigningParams::builder()
            .identity(&identity)
            .region(&self.settings.region)
            .name("s3")
            .time(SystemTime::now())
            .settings(settings)
            .build()
            .ok()?
            .into();
        let signable = SignableRequest::new(
            "GET",
            url.as_str(),
            std::iter::empty(),
            SignableBody::Bytes(&[]),
        )
        .ok()?;
        let (instructions, _) = sign(signable, &params).ok()?.into_parts();

        let mut request = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()
            .ok()?
            .get(&url);
        for (name, value) in instructions.headers() {
            request = request.header(name, value);
        }
        let response = request.send().await.ok()?;
        if !response.status().is_success() {
            return None;
        }
        let body: Value = serde_json::from_slice(&response.bytes().await.ok()?).ok()?;
        capacity_from_info(&body)
    }
}

/// Adds up the drives that are online. With erasure coding part of each
/// drive holds parity, so the usable share is (drives - parity) / drives.
fn capacity_from_info(info: &Value) -> Option<ServerCapacity> {
    let mut total: u64 = 0;
    let mut free: u64 = 0;
    for server in info.get("servers")?.as_array()? {
        for drive in server
            .get("drives")
            .and_then(Value::as_array)
            .into_iter()
            .flatten()
        {
            let state = drive.get("state").and_then(Value::as_str).unwrap_or("ok");
            if state != "ok" {
                continue;
            }
            total += drive.get("totalspace").and_then(Value::as_u64).unwrap_or(0);
            free += drive.get("availspace").and_then(Value::as_u64).unwrap_or(0);
        }
    }
    if total == 0 {
        return None;
    }

    let backend = info.get("backend");
    let parity = backend
        .and_then(|b| b.get("standardSCParity"))
        .and_then(Value::as_u64)
        .unwrap_or(0);
    let per_set = backend
        .and_then(|b| b.get("totalDrivesPerSet"))
        .and_then(Value::as_array)
        .and_then(|a| a.first())
        .and_then(Value::as_u64)
        .unwrap_or(0);
    if parity > 0 && per_set > parity {
        let usable = |n: u64| (n as u128 * (per_set - parity) as u128 / per_set as u128) as u64;
        total = usable(total);
        free = usable(free);
    }
    Some(ServerCapacity {
        total,
        free: free.min(total),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn single_drive() {
        let info = json!({ "servers": [{ "drives": [{ "state": "ok", "totalspace": 100, "availspace": 40 }] }] });
        assert_eq!(
            capacity_from_info(&info),
            Some(ServerCapacity {
                total: 100,
                free: 40
            })
        );
    }

    #[test]
    fn erasure_parity_and_offline_drives() {
        let drive = |state: &str| json!({ "state": state, "totalspace": 1000, "availspace": 500 });
        let info = json!({
            "servers": [{ "drives": [drive("ok"), drive("ok")] }, { "drives": [drive("ok"), drive("ok"), drive("offline")] }],
            "backend": { "standardSCParity": 2, "totalDrivesPerSet": [4] }
        });
        assert_eq!(
            capacity_from_info(&info),
            Some(ServerCapacity {
                total: 2000,
                free: 1000
            })
        );
    }

    #[test]
    fn not_minio() {
        assert_eq!(capacity_from_info(&json!({ "Error": "x" })), None);
        assert_eq!(capacity_from_info(&json!({ "servers": [] })), None);
    }
}
