//! Files dropped on the composer. The webview reports absolute paths it was told about; this
//! side canonicalises each and keeps those inside the chat's folder as folder-relative paths.
//! Nothing here grants access to a new folder: a drop never creates a workspace root. A file
//! from elsewhere is read (its first bytes, to go with a prompt) only when this process itself
//! saw it in the window's native drop event, and only once.

use std::collections::HashSet;
use std::io::Read as _;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use super::commands::{Ws, blocking};
use super::dropped_document::{Documents, MAX_DROP_BYTES, read_whole};
use crate::chats::Chats;
use crate::error::AppError;
use serde::Serialize;
use tauri::State;

/// Most paths looked at in one drop, and the longest one.
pub const MAX_PATHS: usize = 64;
const MAX_PATH_BYTES: usize = 4096;
/// Most dropped files read at once, and how much of each.
const MAX_FILES: usize = 8;
pub const MAX_HEAD_BYTES: u64 = 64 * 1024;

/// The paths of the last native drop on the app's window.
#[derive(Default)]
pub struct Seen(Mutex<Vec<String>>);

impl Seen {
    pub fn record(&self, paths: &[PathBuf]) {
        let paths = paths.iter().take(MAX_PATHS);
        if let Ok(mut seen) = self.0.lock() {
            *seen = paths.map(|p| p.to_string_lossy().into_owned()).collect();
        }
    }

    /// Those of `paths` that were really dropped; each can be claimed once.
    pub fn claim(&self, paths: &[String]) -> HashSet<String> {
        let Ok(mut seen) = self.0.lock() else {
            return HashSet::new();
        };
        let claimed: HashSet<String> = paths.iter().filter(|p| seen.contains(p)).cloned().collect();
        seen.retain(|p| !claimed.contains(p));
        claimed
    }
}

/// A dropped file that cannot be mentioned: the page decides what its bytes are.
#[derive(Debug, PartialEq, Eq, Serialize)]
pub struct DroppedFile {
    pub name: String,
    pub size: u64,
    pub head: Vec<u8>,
    /// The whole of a document in base64, when the page takes documents and it is small enough.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub data: Option<String>,
}

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Dropped {
    /// Folder-relative paths with `/` separators, in drop order.
    pub inside: Vec<String>,
    /// How many were neither inside the folder nor read.
    pub outside: usize,
    /// Dropped files from outside the folder (or whose path cannot be mentioned).
    pub files: Vec<DroppedFile>,
}

/// Sorts dropped absolute paths into those inside `root` (canonical) and the rest, reading
/// the files among the rest that are in `granted`. Without a `root` nothing is inside.
/// `documents` are those the page can attach: one is then attached even from inside.
pub fn classify(
    root: Option<&Path>,
    paths: &[String],
    granted: &HashSet<String>,
    documents: Option<&Documents>,
) -> Dropped {
    let mut dropped = Dropped::default();
    let mut left = MAX_DROP_BYTES;
    for raw in paths.iter().take(MAX_PATHS) {
        match root.map_or(Inside::No, |root| relative_inside(root, raw)) {
            Inside::Root => continue,
            // The engine refuses a mention of a path with whitespace: send such a file's text.
            Inside::Yes(rel) if !rel.contains(char::is_whitespace) => {
                let attach = documents.is_some_and(|d| d.named(Path::new(raw)))
                    && granted.contains(raw)
                    && Path::new(raw).is_file();
                if !attach {
                    dropped.inside.push(rel);
                    continue;
                }
            }
            Inside::Yes(_) | Inside::No => {}
        }
        let room = dropped.files.len() < MAX_FILES;
        match (room && granted.contains(raw)).then(|| read_head(raw)) {
            Some(Some(mut file)) => {
                let path = Path::new(raw);
                if let Some(documents) = documents
                    && (documents.named(path) || documents.begins(&file.head))
                {
                    file.data = read_whole(path, documents.max_bytes, &mut left);
                }
                dropped.files.push(file);
            }
            _ => dropped.outside += 1,
        }
    }
    dropped
}

/// The same for a chat working in `root`. A chat without a folder has none until its first
/// message, and the composer then names the folder every such chat's folder is kept in.
fn sort(
    root: &Path,
    chats: Option<&Path>,
    paths: &[String],
    granted: &HashSet<String>,
    documents: Option<&Documents>,
) -> Dropped {
    let has_folder = chats != Some(root);
    classify(has_folder.then_some(root), paths, granted, documents)
}

/// The first bytes of a regular file; nothing for folders, pipes, devices or failures.
fn read_head(raw: &str) -> Option<DroppedFile> {
    let path = Path::new(raw);
    // Checked before opening: opening a pipe would wait for its writer.
    if !path.metadata().ok()?.is_file() {
        return None;
    }
    let file = std::fs::File::open(path).ok()?;
    let size = file.metadata().ok()?.len();
    let mut head = Vec::new();
    file.take(MAX_HEAD_BYTES).read_to_end(&mut head).ok()?;
    let name = path.file_name()?.to_string_lossy().into_owned();
    Some(DroppedFile {
        name,
        size,
        head,
        data: None,
    })
}

enum Inside {
    Yes(String),
    /// The workspace folder itself: nothing to mention.
    Root,
    No,
}

fn relative_inside(root: &Path, raw: &str) -> Inside {
    let path = Path::new(raw);
    if raw.is_empty() || raw.len() > MAX_PATH_BYTES || raw.contains('\0') || !path.is_absolute() {
        return Inside::No;
    }
    // Canonical: `..` and symlinks are followed to their real target before the check.
    let Ok(real) = crate::os::canonical(path) else {
        return Inside::No;
    };
    let Ok(rel) = real.strip_prefix(root) else {
        return Inside::No;
    };
    let parts: Option<Vec<&str>> = rel.components().map(|c| c.as_os_str().to_str()).collect();
    match parts {
        Some(parts) if parts.is_empty() => Inside::Root,
        Some(parts) => Inside::Yes(parts.join("/")),
        None => Inside::No,
    }
}

/// Which dropped paths lie inside `cwd`, an open workspace.
#[tauri::command]
pub async fn drop_resolve(
    cwd: String,
    paths: Vec<String>,
    documents: Option<Documents>,
    ws: Ws<'_>,
    chats: State<'_, Arc<Chats>>,
) -> Result<Dropped, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    let granted = ws.drops.claim(&paths);
    let chats = chats.root().ok();
    blocking(move || {
        let documents = documents.as_ref();
        Ok(sort(&root, chats.as_deref(), &paths, &granted, documents))
    })
    .await
}

#[cfg(test)]
#[path = "dropped_tests.rs"]
mod tests;
