//! What is in a chat folder: counting it, and copying it where the person chooses. Links are
//! never followed and nothing already there is ever written over.

use std::fs;
use std::io;
use std::path::Path;

use serde::Serialize;

use crate::error::AppError;

use super::{GONE, PLACEHOLDER};

/// Most files counted or copied, and most bytes copied, in one go.
const MAX_FILES: usize = 5_000;
const MAX_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_DEPTH: usize = 32;

#[derive(Debug, Default, PartialEq, Eq, Serialize)]
pub struct Saved {
    pub destination: String,
    pub copied: usize,
    /// Left as they were: something with that name is already there.
    pub kept: usize,
    /// Links, other special files and anything past the limits.
    pub skipped: usize,
}

/// The person's files in a chat folder (at most `MAX_FILES`).
pub fn count(folder: &Path) -> usize {
    let mut found = 0;
    walk(folder, 0, &mut |_, _| {
        found += 1;
        found < MAX_FILES
    });
    found
}

/// Copies the chat's files into `to`, which may not lie inside `chats`.
pub fn save(folder: &Path, to: &Path, chats: &Path) -> Result<Saved, AppError> {
    let to = crate::os::canonical(to)
        .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
    if !to.is_dir() {
        return Err(AppError::Denied("choose a folder".into()));
    }
    if to.starts_with(chats) {
        return Err(AppError::Denied(
            "choose a folder outside the app's own chats".into(),
        ));
    }
    let mut saved = Saved {
        destination: to.to_string_lossy().into_owned(),
        ..Saved::default()
    };
    let (mut seen, mut bytes) = (0, 0u64);
    walk(folder, 0, &mut |path, meta| {
        seen += 1;
        bytes = bytes.saturating_add(meta.len());
        let Ok(rel) = path.strip_prefix(folder) else {
            return true;
        };
        if !meta.is_file() || seen > MAX_FILES || bytes > MAX_BYTES {
            saved.skipped += 1;
        } else {
            match copy_new(path, &to, rel) {
                Ok(()) => saved.copied += 1,
                Err(error) if error.kind() == io::ErrorKind::AlreadyExists => saved.kept += 1,
                Err(_) => saved.skipped += 1,
            }
        }
        seen <= MAX_FILES
    });
    Ok(saved)
}

/// Calls `found` for every file and link below `dir`, until it answers false. The app's own
/// marker files are not the person's.
fn walk(dir: &Path, depth: usize, found: &mut dyn FnMut(&Path, &fs::Metadata) -> bool) -> bool {
    let Ok(entries) = fs::read_dir(dir) else {
        return true;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        let Ok(meta) = fs::symlink_metadata(&path) else {
            continue;
        };
        if meta.is_dir() {
            if depth < MAX_DEPTH && !walk(&path, depth + 1, found) {
                return false;
            }
        } else if !(depth == 0 && marker(&path))
            && entry.file_name() != ".DS_Store"
            && !found(&path, &meta)
        {
            return false;
        }
    }
    true
}

fn marker(path: &Path) -> bool {
    match path.file_name().and_then(|n| n.to_str()) {
        Some(GONE) => true,
        Some(".git") => fs::read_to_string(path).is_ok_and(|text| text == PLACEHOLDER),
        _ => false,
    }
}

/// Copies one file to `to`/`rel`, making the folders on the way. A link or a file where a
/// folder should be is refused, and so is anything already at the end.
fn copy_new(from: &Path, to: &Path, rel: &Path) -> io::Result<()> {
    let mut at = to.to_path_buf();
    let mut parts = rel.components().peekable();
    while let Some(part) = parts.next() {
        at.push(part);
        if parts.peek().is_none() {
            break;
        }
        match fs::symlink_metadata(&at) {
            Ok(meta) if meta.is_dir() => {}
            Ok(_) => return Err(io::Error::other("not a folder")),
            Err(_) => fs::create_dir(&at)?,
        }
    }
    let mut source = fs::File::open(from)?;
    let mut target = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&at)?;
    if let Err(error) = io::copy(&mut source, &mut target) {
        // Half a file is worse than none, and this one is ours.
        let _ = fs::remove_file(&at);
        return Err(error);
    }
    Ok(())
}
