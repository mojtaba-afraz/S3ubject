//! Folders: turning a local folder into uploads with keys that keep its
//! structure, and a prefix into downloads that recreate it on disk without
//! ever writing outside the chosen folder.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::TransferItem;
use crate::{Connection, Error, ErrorKind, Result};

/// Names left out of folder uploads when hidden files are skipped: dot
/// files (`.DS_Store`, `.git`) and the files Windows drops into folders.
pub fn is_hidden(name: &str) -> bool {
    name.starts_with('.')
        || matches!(
            name.to_ascii_lowercase().as_str(),
            "thumbs.db" | "desktop.ini"
        )
}

/// The files in a local folder, with paths relative to it, `/`-separated.
#[derive(Debug, Default)]
pub(crate) struct LocalFolder {
    pub files: Vec<(PathBuf, String, u64)>,
    /// Folders with nothing to upload in them, each ending in `/`.
    pub empty_dirs: Vec<String>,
    pub bytes: u64,
}

/// Walks a folder. Symbolic links are not followed, so a link cannot pull
/// in files from outside it or loop forever.
pub(crate) async fn walk(root: &Path, skip_hidden: bool) -> Result<LocalFolder> {
    let mut found = LocalFolder::default();
    let mut pending = vec![(root.to_path_buf(), String::new())];
    while let Some((dir, rel)) = pending.pop() {
        let mut entries = tokio::fs::read_dir(&dir)
            .await
            .map_err(|e| Error::local(&dir, e))?;
        let mut empty = true;
        while let Some(entry) = entries
            .next_entry()
            .await
            .map_err(|e| Error::local(&dir, e))?
        {
            let name = entry.file_name().to_string_lossy().into_owned();
            if skip_hidden && is_hidden(&name) {
                continue;
            }
            let kind = entry
                .file_type()
                .await
                .map_err(|e| Error::local(&entry.path(), e))?;
            let child = format!("{rel}{name}");
            if kind.is_dir() {
                empty = false;
                pending.push((entry.path(), format!("{child}/")));
            } else if kind.is_file() {
                empty = false;
                let size = entry
                    .metadata()
                    .await
                    .map_err(|e| Error::local(&entry.path(), e))?
                    .len();
                found.bytes += size;
                found.files.push((entry.path(), child, size));
            }
        }
        if empty && !rel.is_empty() {
            found.empty_dirs.push(rel);
        }
    }
    found.files.sort_by(|a, b| a.1.cmp(&b.1));
    found.empty_dirs.sort();
    Ok(found)
}

/// `root` joined with a `/`-separated path from an object key, or `None`
/// when the key would land outside `root` (`..`, or a drive or separator
/// the local system reads differently).
pub fn safe_join(root: &Path, rel: &str) -> Option<PathBuf> {
    let mut path = root.to_path_buf();
    let mut any = false;
    for part in rel.split('/') {
        if part.is_empty() {
            continue;
        }
        let bad = part == "."
            || part == ".."
            || part.contains('\0')
            || (cfg!(windows) && part.contains(['\\', ':']));
        if bad {
            return None;
        }
        path.push(part);
        any = true;
    }
    any.then_some(path)
}

/// `path`, or `name (2)`, `name (3)`… when something is already there.
/// With `keep_extension`, the number goes before the extension.
pub fn unique_path(path: &Path, keep_extension: bool) -> PathBuf {
    if !path.exists() {
        return path.to_path_buf();
    }
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .into_owned();
    let (stem, ext) = match name.rfind('.') {
        Some(i) if keep_extension && i > 0 => (&name[..i], &name[i..]),
        _ => (name.as_str(), ""),
    };
    (2..)
        .map(|n| path.with_file_name(format!("{stem} ({n}){ext}")))
        .find(|p| !p.exists())
        .expect("some number is free")
}

/// The last part of a prefix or key, as a local file or folder name.
fn last_name(key: &str) -> &str {
    key.trim_end_matches('/')
        .rsplit('/')
        .next()
        .unwrap_or_default()
}

/// What uploading a local folder would do, before it starts.
#[derive(Debug, Serialize)]
#[cfg_attr(feature = "specta", derive(specta::Type))]
pub struct FolderSummary {
    pub name: String,
    pub files: u64,
    pub bytes: u64,
    /// Files whose key is already taken in the bucket.
    pub existing: u64,
}

fn folder_name(root: &Path) -> Result<String> {
    root.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .ok_or_else(|| {
            Error::new(
                ErrorKind::LocalFile,
                format!("{} is not a folder", root.display()),
            )
        })
}

impl Connection {
    /// Every key under `prefix`, all folders included.
    pub async fn list_keys(&self, bucket: &str, prefix: &str) -> Result<HashSet<String>> {
        Ok(self
            .list_all(bucket, prefix)
            .await?
            .into_iter()
            .map(|o| o.key)
            .collect())
    }

    /// Counts a local folder and the files in it that already exist under
    /// `key_prefix` + the folder's name.
    pub async fn inspect_folder(
        &self,
        bucket: &str,
        root: &Path,
        key_prefix: &str,
        skip_hidden: bool,
    ) -> Result<FolderSummary> {
        let name = folder_name(root)?;
        let local = walk(root, skip_hidden).await?;
        let base = format!("{key_prefix}{name}/");
        let taken = self.list_keys(bucket, &base).await?;
        let existing = local
            .files
            .iter()
            .filter(|(_, rel, _)| taken.contains(&format!("{base}{rel}")))
            .count() as u64;
        Ok(FolderSummary {
            name,
            files: local.files.len() as u64,
            bytes: local.bytes,
            existing,
        })
    }

    /// The uploads for a local folder, put under `key_prefix` + its name.
    /// Without `replace_existing`, files whose key is taken are left out.
    pub async fn plan_folder_upload(
        &self,
        bucket: &str,
        root: &Path,
        key_prefix: &str,
        skip_hidden: bool,
        replace_existing: bool,
    ) -> Result<Vec<TransferItem>> {
        let name = folder_name(root)?;
        let local = walk(root, skip_hidden).await?;
        let base = format!("{key_prefix}{name}/");
        let taken = if replace_existing {
            HashSet::new()
        } else {
            self.list_keys(bucket, &base).await?
        };
        let mut items: Vec<TransferItem> = local
            .files
            .into_iter()
            .map(|(path, rel, size)| TransferItem::Upload {
                path,
                key: format!("{base}{rel}"),
                size,
            })
            .filter(|item| match item {
                TransferItem::Upload { key, .. } => !taken.contains(key),
                _ => true,
            })
            .collect();
        let mut folders: Vec<String> = local
            .empty_dirs
            .iter()
            .map(|rel| format!("{base}{rel}"))
            .collect();
        if items.is_empty() && folders.is_empty() && !taken.contains(&base) {
            folders.push(base);
        }
        items.extend(
            folders
                .into_iter()
                .filter(|key| !taken.contains(key))
                .map(|key| TransferItem::Folder { key }),
        );
        Ok(items)
    }

    /// The downloads for everything under `prefix`, saved in a new folder
    /// in `dest_dir` named after it (with a number if the name is taken).
    /// Keys that would land outside that folder are refused, not skipped
    /// silently. Returns the new folder and the items.
    pub async fn plan_prefix_download(
        &self,
        bucket: &str,
        prefix: &str,
        dest_dir: &Path,
    ) -> Result<(PathBuf, Vec<TransferItem>)> {
        let name = match last_name(prefix) {
            "" => bucket,
            n => n,
        };
        let name = if safe_join(dest_dir, name).is_some() && !name.contains(['/', '\\']) {
            name
        } else {
            "download"
        };
        let root = unique_path(&dest_dir.join(name), false);
        let objects = self.list_all(bucket, prefix).await?;

        tokio::fs::create_dir_all(&root)
            .await
            .map_err(|e| Error::local(&root, e))?;
        let mut items = Vec::new();
        for object in objects {
            let rel = &object.key[prefix.len()..];
            if rel.is_empty() {
                continue;
            }
            match safe_join(&root, rel) {
                Some(path) if object.key.ends_with('/') => {
                    tokio::fs::create_dir_all(&path)
                        .await
                        .map_err(|e| Error::local(&path, e))?;
                }
                Some(dest) => items.push(TransferItem::Download {
                    key: object.key,
                    dest,
                    size: object.size,
                }),
                None => items.push(TransferItem::Refused {
                    error: Error::new(
                        ErrorKind::UnsafeName,
                        format!("{} would be saved outside the folder", object.key),
                    ),
                    key: object.key,
                }),
            }
        }
        Ok((root, items))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn hidden_names() {
        for name in [".DS_Store", ".git", "Thumbs.db", "desktop.ini"] {
            assert!(is_hidden(name), "{name}");
        }
        assert!(!is_hidden("photo.jpg"));
        assert!(!is_hidden("a.DS_Store"));
    }

    #[test]
    fn keys_cannot_climb_out_of_the_folder() {
        let root = Path::new("/home/me/Downloads/photos");
        assert_eq!(
            safe_join(root, "2026/a.jpg"),
            Some(root.join("2026").join("a.jpg"))
        );
        assert_eq!(safe_join(root, "a//b"), Some(root.join("a").join("b")));
        assert_eq!(safe_join(root, "../../.ssh/authorized_keys"), None);
        assert_eq!(safe_join(root, "a/../../b"), None);
        assert_eq!(safe_join(root, "./a"), None);
        assert_eq!(safe_join(root, "/"), None);
        assert_eq!(safe_join(root, ""), None);
    }

    #[test]
    fn taken_names_get_a_number() {
        let dir = std::env::temp_dir().join(format!("s3ubject-unique-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("a.txt"), b"").unwrap();
        std::fs::write(dir.join("a (2).txt"), b"").unwrap();
        assert_eq!(unique_path(&dir.join("a.txt"), true), dir.join("a (3).txt"));
        assert_eq!(unique_path(&dir.join("b.txt"), true), dir.join("b.txt"));
        std::fs::create_dir_all(dir.join("v1.2")).unwrap();
        assert_eq!(unique_path(&dir.join("v1.2"), false), dir.join("v1.2 (2)"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[tokio::test]
    async fn walk_keeps_structure_and_skips_hidden_files() {
        let dir = std::env::temp_dir().join(format!("s3ubject-walk-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("sub/deeper")).unwrap();
        std::fs::create_dir_all(dir.join("empty")).unwrap();
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::write(dir.join("a.txt"), b"abc").unwrap();
        std::fs::write(dir.join(".DS_Store"), b"x").unwrap();
        std::fs::write(dir.join("sub/deeper/b.bin"), b"12345").unwrap();
        std::fs::write(dir.join(".git/config"), b"x").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink("/etc", dir.join("link")).unwrap();

        let found = walk(&dir, true).await.unwrap();
        let rels: Vec<&str> = found.files.iter().map(|f| f.1.as_str()).collect();
        assert_eq!(rels, vec!["a.txt", "sub/deeper/b.bin"]);
        assert_eq!(found.bytes, 8);
        assert_eq!(found.empty_dirs, vec!["empty/"]);

        let all = walk(&dir, false).await.unwrap();
        assert_eq!(all.files.len(), 4, "hidden files kept when asked");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
