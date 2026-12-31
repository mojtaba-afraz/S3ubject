//! Connection secrets live in the operating system's credential store
//! (macOS Keychain, Windows Credential Manager, Secret Service on Linux),
//! never in the webview's localStorage. The frontend only knows a
//! connection's id; the keys are read here when a client is built and are
//! never sent back to the frontend.

use s3ubject_core::{Error, ErrorKind, Keys};
use tauri::State;

use crate::clients::ClientCache;

/// Keychain "service" name; one entry per connection, keyed by its id.
/// Each entry holds the connection's [`Keys`] as JSON.
const SERVICE: &str = "dev.s3ubject.app";

fn entry(connection_id: &str) -> Result<keyring::Entry, Error> {
    if connection_id.trim().is_empty() {
        return Err(Error::new(ErrorKind::Other, "Connection id is empty."));
    }
    keyring::Entry::new(SERVICE, connection_id).map_err(describe)
}

fn describe(err: keyring::Error) -> Error {
    match err {
        keyring::Error::NoEntry => Error::new(
            ErrorKind::NoKeys,
            "No saved keys for this connection. Remove it and add it again with its keys.",
        ),
        keyring::Error::NoStorageAccess(_) | keyring::Error::PlatformFailure(_) => {
            let hint = if cfg!(target_os = "linux") {
                " On Linux, a Secret Service (such as GNOME Keyring or KWallet) must be installed and unlocked."
            } else {
                ""
            };
            Error::new(
                ErrorKind::Keychain,
                format!("Could not reach the system keychain: {err}.{hint}"),
            )
        }
        other => Error::new(ErrorKind::Keychain, format!("Keychain error: {other}")),
    }
}

/// Keychain calls can block (an OS unlock prompt, a D-Bus round trip),
/// so they run off the async runtime's worker threads.
async fn blocking<T, F>(f: F) -> Result<T, Error>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, Error> + Send + 'static,
{
    tokio::task::spawn_blocking(f)
        .await
        .map_err(|e| Error::new(ErrorKind::Keychain, format!("Keychain task failed: {e}")))?
}

pub async fn load(connection_id: &str) -> Result<Keys, Error> {
    let id = connection_id.to_owned();
    blocking(move || {
        let raw = entry(&id)?.get_password().map_err(describe)?;
        serde_json::from_str(&raw).map_err(|_| {
            Error::new(
                ErrorKind::NoKeys,
                "The saved keys for this connection are unreadable. Remove it and add it again.",
            )
        })
    })
    .await
}

#[tauri::command]
pub async fn save_credentials(
    clients: State<'_, ClientCache>,
    connection_id: String,
    access_key: String,
    secret_key: String,
) -> Result<(), Error> {
    let keys = Keys::new(&access_key, &secret_key);
    if keys.access_key.is_empty() || keys.secret_key.is_empty() {
        return Err(Error::new(
            ErrorKind::InvalidCredentials,
            "Access key and secret key are required.",
        ));
    }
    clients.forget(&connection_id);
    blocking(move || {
        let raw = serde_json::to_string(&keys).map_err(Error::other)?;
        entry(&connection_id)?.set_password(&raw).map_err(describe)
    })
    .await
}

/// Deleting keys that were never saved is not an error.
#[tauri::command]
pub async fn delete_credentials(
    clients: State<'_, ClientCache>,
    connection_id: String,
) -> Result<(), Error> {
    clients.forget(&connection_id);
    blocking(move || match entry(&connection_id)?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => Err(describe(e)),
    })
    .await
}

#[tauri::command]
pub async fn has_credentials(connection_id: String) -> Result<bool, Error> {
    blocking(move || match entry(&connection_id)?.get_password() {
        Ok(_) => Ok(true),
        Err(keyring::Error::NoEntry) => Ok(false),
        Err(e) => Err(describe(e)),
    })
    .await
}
