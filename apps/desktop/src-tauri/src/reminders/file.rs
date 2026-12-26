//! The reminders file: read with a bound, replaced whole, and never thrown away. It is not one
//! of the files the page can write.

use std::fs;
use std::io::{self, Read as _, Write as _};
use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::item::{Item, MAX_ITEMS};

const VERSION: u32 = 1;
const MAX_BYTES: u64 = 1024 * 1024;
/// Where a file that cannot be understood is put. The uninstaller removes these by name.
const DAMAGED: [&str; 3] = [
    "reminders.damaged.json",
    "reminders.damaged-2.json",
    "reminders.damaged-3.json",
];

#[derive(Debug, Default, Serialize)]
pub struct Saved {
    version: u32,
    /// The number the next id is made from.
    pub next: u64,
    pub items: Vec<Item>,
    /// The person turned off reminders set from a chat. Kept here, with the list, because an
    /// older app rewrites the settings without what it does not know.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub model_off: bool,
}

pub enum Loaded {
    Read(Saved),
    /// Something in it could not be understood; the file as it was is kept aside.
    Damaged(Saved),
    /// It is there and cannot be read, or a newer version wrote it: it is left alone.
    Unreadable,
}

#[derive(Deserialize)]
struct Raw {
    version: u32,
    #[serde(default)]
    next: u64,
    items: Vec<Value>,
    #[serde(default)]
    model_off: bool,
}

/// Released by name when it is dropped: a child process that is just starting can hold the open
/// file for a moment after it is closed here.
pub struct Lock(fs::File);

impl Drop for Lock {
    fn drop(&mut self) {
        let _ = self.0.unlock();
    }
}

/// Takes the lock that says the reminders are being kept. The second answer is whether another
/// running app has it. A disk that cannot be locked does not stop the reminders.
pub fn lock(path: &Path) -> (Option<Lock>, bool) {
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    // Read and write: Windows refuses to lock a file that is only open for appending.
    let file = fs::OpenOptions::new()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(path.with_extension("lock"));
    let Ok(file) = file else {
        return (None, false);
    };
    match file.try_lock() {
        Err(fs::TryLockError::WouldBlock) => (None, true),
        _ => (Some(Lock(file)), false),
    }
}

pub fn load(path: &Path) -> Loaded {
    let mut bytes = Vec::new();
    let read =
        fs::File::open(path).and_then(|file| file.take(MAX_BYTES + 1).read_to_end(&mut bytes));
    match read {
        Err(error) if error.kind() == io::ErrorKind::NotFound => return Loaded::Read(Saved::new()),
        Err(_) => return Loaded::Unreadable,
        Ok(_) => {}
    }
    let raw = serde_json::from_slice::<Raw>(&bytes)
        .ok()
        .filter(|_| bytes.len() as u64 <= MAX_BYTES);
    if raw.as_ref().is_some_and(|r| r.version > VERSION) {
        return Loaded::Unreadable;
    }
    let mut saved = Saved::new();
    let mut whole = false;
    // What cannot be read is off.
    saved.model_off = true;
    if let Some(raw) = raw {
        saved.model_off = raw.model_off;
        let count = raw.items.len();
        saved.next = raw.next;
        saved.items = raw
            .items
            .into_iter()
            .filter_map(|item| serde_json::from_value(item).ok())
            .take(MAX_ITEMS)
            .collect();
        whole = saved.items.len() == count;
    }
    if whole {
        Loaded::Read(saved)
    } else if keep_aside(path).is_ok() {
        Loaded::Damaged(saved)
    } else {
        Loaded::Unreadable
    }
}

impl Saved {
    fn new() -> Self {
        Self {
            version: VERSION,
            ..Self::default()
        }
    }
}

fn keep_aside(path: &Path) -> io::Result<()> {
    let free = DAMAGED
        .iter()
        .map(|name| path.with_file_name(name))
        .find(|aside| !aside.exists());
    fs::rename(
        path,
        free.unwrap_or_else(|| path.with_file_name(DAMAGED[2])),
    )
}

pub fn save(path: &Path, saved: &Saved) -> io::Result<()> {
    let bytes = serde_json::to_vec(saved)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)?;
    }
    let temporary = path.with_extension("json.tmp");
    let mut file = fs::File::create(&temporary)?;
    file.write_all(&bytes)?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temporary, path)
}
