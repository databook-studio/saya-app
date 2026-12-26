//! The app's identifier changed for the public beta, and with it the folder that holds its
//! data. The first start under the new one copies the app's own files over, once. The old
//! folder is left as it was. Worktrees stay where they are: git, the records and the engine's
//! chats all name them by their full path.

use std::fs::{self, File, Metadata, OpenOptions};
use std::io::{ErrorKind, Read as _, Write as _};
use std::path::Path;

use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::MessageDialogKind;

use crate::error::AppError;

/// The identifier the app had before 0.1.0; its folder sits beside the new one.
pub const OLD_IDENTIFIER: &str = "dev.saya.app";

/// Written in the new folder once everything was copied.
pub const MARKER: &str = "moved-from-dev.saya.app";

/// Every file the app keeps: the page's five and the two Rust-owned records.
const FILES: [&str; 7] = [
    "chat-meta.json",
    "app-state.json",
    "settings.json",
    "drafts.json",
    "prompts.json",
    "workspaces.json",
    "worktrees.json",
];

/// Far above what the app writes itself.
const MAX_BYTES: u64 = 1024 * 1024;

#[derive(Debug, PartialEq, Eq)]
pub enum Outcome {
    /// No earlier folder, or it was brought over before.
    Nothing,
    Copied(usize),
}

fn failed(what: &str) -> AppError {
    AppError::Storage(format!("could not bring over {what}"))
}

/// What is at `path`, without following a link; `None` when there is nothing.
fn look(path: &Path) -> Result<Option<Metadata>, AppError> {
    match fs::symlink_metadata(path) {
        Ok(found) => Ok(Some(found)),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        Err(_) => Err(failed("a file that cannot be looked at")),
    }
}

/// The content of the plain file that `seen` described, and of nothing that took its place.
fn read(path: &Path, seen: &Metadata, name: &str) -> Result<Vec<u8>, AppError> {
    if !seen.is_file() || seen.len() > MAX_BYTES {
        return Err(failed(name));
    }
    let file = File::open(path).map_err(|_| failed(name))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt as _;
        let opened = file.metadata().map_err(|_| failed(name))?;
        if (opened.dev(), opened.ino()) != (seen.dev(), seen.ino()) {
            return Err(failed(name));
        }
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| failed(name))?;
    if bytes.len() as u64 > MAX_BYTES {
        return Err(failed(name));
    }
    Ok(bytes)
}

/// Copies one file whole and checks what arrived. False when there was nothing to copy, or
/// the new folder already has its own.
fn copy(old: &Path, new: &Path, name: &str) -> Result<bool, AppError> {
    let (from, to) = (old.join(name), new.join(name));
    let Some(seen) = look(&from)? else {
        return Ok(false);
    };
    if look(&to)?.is_some() {
        return Ok(false);
    }
    let bytes = read(&from, &seen, name)?;
    let temp = new.join(format!("{name}.moving"));
    let _ = fs::remove_file(&temp);
    let written = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&temp)
        .and_then(|mut file| {
            file.write_all(&bytes)?;
            file.sync_all()
        });
    if written.is_err() || fs::read(&temp).ok().as_ref() != Some(&bytes) {
        let _ = fs::remove_file(&temp);
        return Err(failed(name));
    }
    fs::rename(&temp, &to).map_err(|_| failed(name))?;
    Ok(true)
}

/// Copies the app's files from `old` into `new`. Every file is tried; one that fails leaves no
/// marker, so the next start tries again (without replacing what the new app has written).
pub fn migrate(old: &Path, new: &Path) -> Result<Outcome, AppError> {
    let Some(folder) = look(old)? else {
        return Ok(Outcome::Nothing);
    };
    if look(&new.join(MARKER))?.is_some() {
        return Ok(Outcome::Nothing);
    }
    if !folder.is_dir() {
        return Err(failed("a folder that is a link"));
    }
    fs::create_dir_all(new).map_err(|_| failed("into a folder that cannot be made"))?;
    let mut copied = 0;
    let mut first_failure = None;
    for name in FILES {
        match copy(old, new, name) {
            Ok(true) => copied += 1,
            Ok(false) => {}
            Err(error) => first_failure = first_failure.or(Some(error)),
        }
    }
    if let Some(error) = first_failure {
        return Err(error);
    }
    fs::write(new.join(MARKER), b"").map_err(|_| failed("the last step"))?;
    Ok(Outcome::Copied(copied))
}

/// Runs the move for this start, and says something only when it fails.
pub fn at_start<R: Runtime>(app: &AppHandle<R>, new: &Path) {
    let Some(old) = new.parent().map(|data| data.join(OLD_IDENTIFIER)) else {
        return;
    };
    if migrate(&old, new).is_err() {
        let text = format!(
            "SAYA could not bring over everything from its earlier version. Nothing was lost: \
             it is all still in\n\n{}\n\nSAYA will try again the next time it starts.",
            old.display()
        );
        crate::dialog::message(app, text)
            .title("Earlier settings")
            .kind(MessageDialogKind::Warning)
            .show(|_| {});
    }
}

#[cfg(test)]
#[path = "migrate_tests.rs"]
mod tests;
