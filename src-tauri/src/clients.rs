//! One S3 client per connection, kept for the life of the app. Building a
//! client reads the keys from the keychain, which can be slow or ask the
//! user, so it is done once per connection instead of on every call.

use std::collections::HashMap;
use std::sync::Mutex;

use s3ubject_core::{Connection, Error, Settings};

use crate::credentials;

#[derive(Default)]
pub struct ClientCache(Mutex<HashMap<String, Connection>>);

impl ClientCache {
    /// The client for a saved connection. A new one is built the first
    /// time, and again when the connection's region or endpoint changed.
    pub async fn get(&self, id: &str, settings: Settings) -> Result<Connection, Error> {
        if let Some(conn) = self.lock().get(id) {
            if conn.settings() == &settings {
                return Ok(conn.clone());
            }
        }
        // Not under the lock: reading the keychain can wait on the user.
        let keys = credentials::load(id).await?;
        let conn = Connection::new(settings, keys).await;
        self.lock().insert(id.to_owned(), conn.clone());
        Ok(conn)
    }

    /// Drops the client, so the next call reads the keys again.
    pub fn forget(&self, id: &str) {
        self.lock().remove(id);
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, HashMap<String, Connection>> {
        // A panic while holding the lock leaves the map whole; keep using it.
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}
