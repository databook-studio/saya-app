//! Chats without a folder. Each gets one of its own, `<app-data>/chats/<date>-<id>`, made here
//! on the first message. The page never names a path: it only hands back one it was given, and
//! only a folder this module made (and recorded) is ever counted, copied from or removed.

pub mod commands;
mod copy;
mod name;
#[cfg(test)]
mod tests;

use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use crate::error::AppError;

pub use copy::{Saved, count, save};

/// In a chat folder below a git repository (a home folder can be one): a `.git` file pointing
/// nowhere, so that git stops here instead of taking the repository above for the chat's.
pub const PLACEHOLDER: &str = "gitdir: ./.none\n";

/// Left in a folder that was put back empty because the chat's own had disappeared.
pub const GONE: &str = ".saya-files-gone";

const RECORD: &str = "chats.json";

#[derive(Default)]
pub struct Chats {
    inner: Mutex<Option<Inner>>,
    /// Folders the person just agreed, in a native dialog, to delete.
    approved: Mutex<HashMap<String, Instant>>,
}

/// How long an agreed delete stands, for the engine to do its part first.
pub const APPROVAL: Duration = Duration::from_secs(300);

struct Inner {
    root: PathBuf,
    record: PathBuf,
}

fn refused() -> AppError {
    AppError::Denied("the app did not make that folder".into())
}

impl Chats {
    /// Makes `<data>/chats`, puts back any recorded folder that has gone, and returns it.
    pub fn attach(&self, data: &Path) -> Result<PathBuf, AppError> {
        let data = crate::os::canonical(data)
            .or_else(|_| fs::create_dir_all(data).and_then(|()| crate::os::canonical(data)))
            .map_err(|_| AppError::Workspace("the app's data folder cannot be made".into()))?;
        let root = data.join("chats");
        match fs::symlink_metadata(&root) {
            Ok(meta) if meta.is_dir() => {}
            Ok(_) => return Err(AppError::Denied("the chats folder is not a folder".into())),
            Err(_) => fs::create_dir(&root)
                .map_err(|_| AppError::Workspace("the chats folder cannot be made".into()))?,
        }
        let record = data.join(RECORD);
        for name in names(&record) {
            let folder = root.join(name);
            if fs::symlink_metadata(&folder).is_err() {
                put_back(&folder);
            }
        }
        *self.inner.lock().map_err(|_| refused())? = Some(Inner {
            root: root.clone(),
            record,
        });
        Ok(root)
    }

    pub fn root(&self) -> Result<PathBuf, AppError> {
        self.with(|inner| Ok(inner.root.clone()))
    }

    /// A new folder for one chat. Never reuses anything already there.
    pub fn create(&self) -> Result<PathBuf, AppError> {
        self.with(|inner| {
            for _ in 0..8 {
                let name = name::fresh();
                let folder = inner.root.join(&name);
                // Fails on anything already there, a link included.
                if fs::create_dir(&folder).is_ok() {
                    let mut all = names(&inner.record);
                    all.push(name);
                    keep(&inner.record, &all)?;
                    fence(&folder);
                    return Ok(folder);
                }
            }
            Err(AppError::Workspace(
                "the chat's folder cannot be made".into(),
            ))
        })
    }

    /// Readies a chat's folder for use. True when its files are gone.
    pub fn open(&self, folder: &str) -> Result<bool, AppError> {
        self.with(|inner| {
            let folder = recorded(inner, folder)?;
            match fs::symlink_metadata(&folder) {
                Ok(meta) if meta.is_dir() => fence(&folder),
                Ok(_) => return Err(refused()),
                Err(_) => put_back(&folder),
            }
            Ok(folder.join(GONE).is_file())
        })
    }

    /// The folder, only when this module made it and it is a real folder of that name.
    pub fn own(&self, folder: &str) -> Result<PathBuf, AppError> {
        self.with(|inner| {
            let folder = recorded(inner, folder)?;
            match fs::symlink_metadata(&folder) {
                Ok(meta) if meta.is_dir() => Ok(folder),
                _ => Err(refused()),
            }
        })
    }

    /// Removes a chat's folder with what is in it, and forgets it.
    pub fn remove(&self, folder: &str) -> Result<(), AppError> {
        let folder = self.own(folder)?;
        fs::remove_dir_all(&folder)
            .map_err(|_| AppError::Workspace("the files could not be deleted".into()))?;
        self.with(|inner| {
            let mut all = names(&inner.record);
            all.retain(|name| folder != inner.root.join(name));
            keep(&inner.record, &all)
        })
    }

    pub fn approve_at(&self, folder: &str, at: Instant) {
        if let Ok(mut approved) = self.approved.lock() {
            approved.insert(folder.to_string(), at);
        }
    }

    /// Whether this folder's delete was agreed and still stands. Asking spends it.
    pub fn take_approval(&self, folder: &str) -> bool {
        let at = self.approved.lock().ok().and_then(|mut a| a.remove(folder));
        at.is_some_and(|at| at.elapsed() < APPROVAL)
    }

    fn with<T>(&self, work: impl FnOnce(&Inner) -> Result<T, AppError>) -> Result<T, AppError> {
        let inner = self.inner.lock().map_err(|_| refused())?;
        work(inner.as_ref().ok_or_else(|| {
            AppError::Workspace("chats without a folder are not available".into())
        })?)
    }
}

/// `folder` when it is, letter for letter, one this module made and recorded.
fn recorded(inner: &Inner, folder: &str) -> Result<PathBuf, AppError> {
    names(&inner.record)
        .into_iter()
        .map(|name| inner.root.join(name))
        .find(|own| own.as_os_str() == folder)
        .ok_or_else(refused)
}

fn names(record: &Path) -> Vec<String> {
    let Ok(text) = fs::read_to_string(record) else {
        return Vec::new();
    };
    let all: Vec<String> = serde_json::from_str(&text).unwrap_or_default();
    all.into_iter().filter(|name| name::ours(name)).collect()
}

/// Written beside and moved over, so a crash leaves the old record.
fn keep(record: &Path, names: &[String]) -> Result<(), AppError> {
    let next = record.with_extension("json.tmp");
    serde_json::to_vec(names)
        .map_err(std::io::Error::other)
        .and_then(|bytes| fs::write(&next, bytes))
        .and_then(|()| fs::rename(&next, record))
        .map_err(|_| AppError::Workspace("the list of chats cannot be saved".into()))
}

/// Keeps git, the engine's and anyone's, from taking a repository above for this folder's.
fn fence(folder: &Path) {
    let above = folder.ancestors().skip(1);
    let inside_a_repository = above
        .into_iter()
        .any(|dir| dir.join(".git").symlink_metadata().is_ok());
    let mark = folder.join(".git");
    if inside_a_repository && mark.symlink_metadata().is_err() {
        let _ = fs::write(mark, PLACEHOLDER);
    }
}

/// An empty folder where a chat's was, so that the engine can still list and read the chat.
fn put_back(folder: &Path) {
    if fs::create_dir(folder).is_ok() {
        let _ = fs::write(folder.join(GONE), "");
        fence(folder);
    }
}
