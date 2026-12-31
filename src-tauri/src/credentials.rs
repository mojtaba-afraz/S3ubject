//! Connection secrets live in the operating system's credential store
//! (macOS Keychain, Windows Credential Manager, Secret Service on Linux),
//! never in the webview's localStorage. The frontend only knows a
//! connection's id; the keys are read here when a client is built and are
//! never sent back to the frontend.

use serde::{Deserialize, Serialize};

/// Keychain "service" name; one entry per connection, keyed by its id.
const SERVICE: &str = "dev.s3ubject.app";

#[derive(Serialize, Deserialize)]
pub struct Credentials {
    pub access_key: String,
    pub secret_key: String,
}

// Keep secrets out of logs and error messages.
impl std::fmt::Debug for Credentials {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("Credentials").finish_non_exhaustive()
    }
}

fn entry(connection_id: &str) -> Result<keyring::Entry, String> {
    if connection_id.trim().is_empty() {
        return Err("Connection id is empty.".into());
    }
    keyring::Entry::new(SERVICE, connection_id).map_err(describe)
}

fn describe(err: keyring::Error) -> String {
    match err {
        keyring::Error::NoEntry => {
            "No saved keys for this connection. Remove it and add it again with its keys.".into()
        }
        keyring::Error::NoStorageAccess(_) | keyring::Error::PlatformFailure(_) => {
            let hint = if cfg!(target_os = "linux") {
                " On Linux, a Secret Service (such as GNOME Keyring or KWallet) must be installed and unlocked."
            } else {
                ""
            };
            format!("Could not reach the system keychain: {err}.{hint}")
        }
        other => format!("Keychain error: {other}"),
    }
}

/// Keychain calls can block (an OS unlock prompt, a D-Bus round trip),
/// so they run off the async runtime's worker threads.
async fn blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| format!("Keychain task failed: {e}"))?
}

pub async fn load(connection_id: &str) -> Result<Credentials, String> {
    let id = connection_id.to_owned();
    blocking(move || {
        let raw = entry(&id)?.get_password().map_err(describe)?;
        serde_json::from_str(&raw).map_err(|_| {
            "The saved keys for this connection are unreadable. Remove it and add it again.".into()
        })
    })
    .await
}

#[tauri::command]
pub async fn save_credentials(
    connection_id: String,
    access_key: String,
    secret_key: String,
) -> Result<(), String> {
    let access_key = access_key.trim().to_owned();
    let secret_key = secret_key.trim().to_owned();
    if access_key.is_empty() || secret_key.is_empty() {
        return Err("Access key and secret key are required.".into());
    }
    blocking(move || {
        let raw = serde_json::to_string(&Credentials {
            access_key,
            secret_key,
        })
        .map_err(|e| e.to_string())?;
        entry(&connection_id)?.set_password(&raw).map_err(describe)
    })
    .await
}

/// Deleting keys that were never saved is not an error.
#[tauri::command]
pub async fn delete_credentials(connection_id: String) -> Result<(), String> {
    blocking(move || match entry(&connection_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(describe(e)),
    })
    .await
}

#[tauri::command]
pub async fn has_credentials(connection_id: String) -> Result<bool, String> {
    blocking(move || match entry(&connection_id)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(describe(e)),
    })
    .await
}
