//! The worktrees the app created: a Rust-owned JSON file in the app data dir. Only these
//! may be removed from the app, and only their branches deleted. The webview cannot write it.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

pub const MAX_RECORDS: usize = 200;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Record {
    /// Canonical worktree folder.
    pub path: String,
    pub branch: String,
    /// Canonical folder of the repository it was made from.
    pub repo: String,
}

#[derive(Default)]
pub struct Records {
    list: Mutex<Vec<Record>>,
    file: Mutex<Option<PathBuf>>,
}

impl Records {
    pub fn attach(&self, file: PathBuf) {
        let saved = load(&file);
        if let Ok(mut list) = self.list.lock() {
            *list = saved;
        }
        if let Ok(mut f) = self.file.lock() {
            *f = Some(file);
        }
    }

    pub fn all(&self) -> Vec<Record> {
        self.list.lock().map(|l| l.clone()).unwrap_or_default()
    }

    pub fn find(&self, path: &Path) -> Option<Record> {
        let wanted = path.to_string_lossy();
        self.all().into_iter().find(|r| r.path == wanted)
    }

    /// False when the record book is full or unavailable (nothing was added).
    pub fn add(&self, record: Record) -> bool {
        let Ok(mut list) = self.list.lock() else {
            return false;
        };
        if list.len() >= MAX_RECORDS {
            return false;
        }
        list.push(record);
        self.persist(&list);
        true
    }

    pub fn forget(&self, path: &Path) {
        let wanted = path.to_string_lossy();
        if let Ok(mut list) = self.list.lock() {
            list.retain(|r| r.path != wanted);
            self.persist(&list);
        }
    }

    fn persist(&self, list: &[Record]) {
        let Some(file) = self.file.lock().ok().and_then(|f| f.clone()) else {
            return;
        };
        let Ok(json) = serde_json::to_string(list) else {
            return;
        };
        if let Some(dir) = file.parent() {
            let _ = fs::create_dir_all(dir);
        }
        let tmp = file.with_extension("json.tmp");
        if fs::write(&tmp, json).is_ok() && fs::rename(&tmp, &file).is_err() {
            let _ = fs::remove_file(&tmp);
        }
    }
}

/// Records from the file whose worktree folder still exists.
fn load(file: &Path) -> Vec<Record> {
    let Ok(text) = fs::read_to_string(file) else {
        return Vec::new();
    };
    let mut list: Vec<Record> = serde_json::from_str(&text).unwrap_or_default();
    list.retain(|r| Path::new(&r.path).is_dir());
    list.truncate(MAX_RECORDS);
    list
}
