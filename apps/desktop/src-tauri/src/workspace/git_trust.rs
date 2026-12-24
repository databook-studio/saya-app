//! The gate every git and gh call passes: a folder whose own Git settings could run programs
//! is used only after the user trusted exactly those settings, in a native dialog. Trust is
//! kept by the app per canonical folder and per digest of the settings, so a change asks
//! again. It is read right before each call. The user's global and system settings are theirs.

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard};

use serde::{Deserialize, Serialize};

pub use super::git_inspect::Setting;
use super::git_keys::{network_address, runs_a_program};
use super::{git_inspect, sha256};
use crate::error::AppError;
use crate::shown;

const MAX_TRUSTED: usize = 200;
/// Names and values are the folder's own text: what is shown of them is bounded. A question
/// that cannot show everything offers no "trust".
const MAX_SHOWN: usize = 12;
const MAX_FILES: usize = 4;
const MAX_NAME: usize = 100;
const MAX_VALUE: usize = 160;
const MAX_QUESTION: usize = 2000;

#[derive(Serialize, Deserialize, PartialEq, Eq)]
struct Entry {
    folder: String,
    digest: String,
}

struct Store {
    list: Vec<Entry>,
    file: Option<PathBuf>,
}

static STORE: Mutex<Store> = Mutex::new(Store {
    list: Vec::new(),
    file: None,
});

fn store() -> MutexGuard<'static, Store> {
    STORE
        .lock()
        .unwrap_or_else(std::sync::PoisonError::into_inner)
}

/// Where trust is saved, and what was saved there. Called once at startup.
pub fn attach(file: PathBuf) {
    let mut store = store();
    store.list = load(&file);
    store.file = Some(file);
}

fn load(file: &Path) -> Vec<Entry> {
    fs::read_to_string(file)
        .ok()
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

fn save(file: &Path, list: &[Entry]) {
    let Ok(json) = serde_json::to_string(list) else {
        return;
    };
    if let Some(dir) = file.parent() {
        let _ = fs::create_dir_all(dir);
    }
    let tmp = file.with_extension("json.tmp");
    if fs::write(&tmp, json).is_ok() && fs::rename(&tmp, file).is_err() {
        let _ = fs::remove_file(&tmp);
    }
}

/// What a folder's settings are now.
pub struct Report {
    folder: String,
    digest: String,
    pub settings: Vec<Setting>,
}

impl Report {
    /// Nothing needs trust, or exactly this has it.
    pub fn allowed(&self) -> bool {
        self.settings.is_empty()
            || store()
                .list
                .iter()
                .any(|e| e.folder == self.folder && e.digest == self.digest)
    }

    /// Records the user's "trust", for exactly the settings in this report.
    pub fn trust(&self) {
        let mut store = store();
        store.list.retain(|e| e.folder != self.folder);
        store.list.push(Entry {
            folder: self.folder.clone(),
            digest: self.digest.clone(),
        });
        let extra = store.list.len().saturating_sub(MAX_TRUSTED);
        store.list.drain(..extra);
        if let Some(file) = &store.file {
            save(file, &store.list);
        }
    }

    /// What runs a program first, then what reaches somewhere, then the rest.
    fn ordered(&self) -> Vec<&Setting> {
        let mut ordered: Vec<&Setting> = self.settings.iter().collect();
        ordered.sort_by_key(|s| {
            let key = key_of(&s.name);
            let reaches = [
                "include",
                "url.",
                "address of",
                "remotes/",
                "branches/",
                "protocol.",
            ];
            match key {
                _ if runs_a_program(key) => 0,
                _ if reaches.iter().any(|r| key.starts_with(r)) => 1,
                _ => 2,
            }
        });
        ordered
    }

    /// The setting names, safe to show.
    pub fn names(&self) -> Vec<String> {
        let mut names: Vec<String> = self.ordered().iter().map(|s| name_shown(&s.name)).collect();
        names.dedup();
        let more = names.len().saturating_sub(MAX_SHOWN);
        names.truncate(MAX_SHOWN);
        if more > 0 {
            names.push(format!("and {more} more"));
        }
        names
    }

    /// `name = value` lines for the native question.
    pub fn lines(&self) -> String {
        let mut lines: Vec<String> = self
            .ordered()
            .iter()
            .take(MAX_SHOWN)
            .map(|s| {
                let key = key_of(&s.name);
                let value = if key.ends_with(".extraheader") {
                    "(hidden)".to_string()
                } else if runs_a_program(key) {
                    shown::text(&s.value, MAX_VALUE)
                } else {
                    shown::address(&s.value, MAX_VALUE)
                };
                format!("{} = {value}", name_shown(&s.name))
            })
            .collect();
        let more = self.settings.len().saturating_sub(MAX_SHOWN);
        if more > 0 {
            lines.push(format!("and {more} more"));
        }
        lines.join("\n")
    }

    /// Whether one question can show every setting, each of them in full.
    pub fn fits(&self) -> bool {
        self.settings.len() <= MAX_SHOWN
            && self.settings.iter().all(|s| {
                let hidden = key_of(&s.name).ends_with(".extraheader");
                shown::fits(&s.name, MAX_NAME) && (hidden || shown::fits(&s.value, MAX_VALUE))
            })
            && self.lines().chars().count() <= MAX_QUESTION
    }

    /// The files the settings are written in, safe to show.
    pub fn files(&self) -> Vec<String> {
        let mut files: Vec<String> = self
            .settings
            .iter()
            .filter(|s| !s.file.is_empty())
            .map(|s| shown::text(&crate::os::written_path(&s.file), 300))
            .collect();
        files.sort();
        files.dedup();
        files.truncate(MAX_FILES);
        files
    }
}

/// The setting's key, without the submodule's path before it.
fn key_of(name: &str) -> &str {
    name.rsplit_once(": ").map_or(name, |(_, key)| key)
}

/// A `url.<address>.insteadof` name carries an address: its password goes.
fn name_shown(name: &str) -> String {
    let parts = name.split_once('.').and_then(|(section, rest)| {
        let (middle, last) = rest.rsplit_once('.')?;
        matches!(section, "url" | "credential")
            .then(|| format!("{section}.{}.{last}", shown::without_password(middle)))
    });
    shown::text(parts.as_deref().unwrap_or(name), MAX_NAME)
}

/// The protocol of an address that is not on the network: a helper's name, or `file`.
fn protocol(url: &str) -> Option<String> {
    let name = url
        .split_once("::")
        .or_else(|| url.split_once("://"))
        .map_or("file", |(name, _)| name);
    let plain = |c: char| c.is_ascii_alphanumeric() || "+-._".contains(c);
    (!name.is_empty() && name.chars().all(plain)).then(|| name.to_string())
}

/// What a push to `urls` needs beyond the network protocols. Each other address must be
/// among exactly what the user trusted.
pub fn protocols(folder: &Path, urls: &[String]) -> Result<Vec<String>, AppError> {
    let report = inspect(folder)?;
    let mut all = Vec::new();
    for url in urls.iter().filter(|url| !network_address(url)) {
        let of_origin = [
            "address of remote origin",
            "remote.origin.url",
            "remote.origin.pushurl",
        ];
        let trusted = report.allowed()
            && report
                .settings
                .iter()
                .any(|s| s.value == *url && of_origin.contains(&s.name.as_str()));
        let Some(protocol) = protocol(url).filter(|_| trusted) else {
            return Err(AppError::Denied(format!(
                "SAYA cannot push to {}: it is not an address you trusted.",
                shown::address(url, 120)
            )));
        };
        all.push(protocol);
    }
    all.sort();
    all.dedup();
    Ok(all)
}

/// Reads the folder's settings as git would use them now.
pub fn inspect(folder: &Path) -> Result<Report, AppError> {
    let real = crate::os::canonical(folder)
        .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
    let settings = git_inspect::flagged(&real)?;
    let mut bytes = Vec::new();
    for part in settings.iter().flat_map(|s| [&s.name, &s.exact]) {
        bytes.extend((part.len() as u64).to_be_bytes());
        bytes.extend(part.as_bytes());
    }
    Ok(Report {
        folder: real.to_string_lossy().into_owned(),
        digest: sha256::hex(&bytes),
        settings,
    })
}

/// Refuses a folder whose settings need a trust it does not have. Call right before git or gh.
pub fn guard(folder: &Path) -> Result<(), AppError> {
    let report = inspect(folder)?;
    if report.allowed() {
        return Ok(());
    }
    Err(AppError::Denied(format!(
        "This folder's Git settings run programs, so SAYA has not used Git here: {}. \
         You can trust them in the Changes pane.",
        report.names().join(", ")
    )))
}

/// A worktree the app just made shares its repository's settings, so it shares its trust.
pub fn inherit(from: &Path, to: &Path) {
    if let (Ok(from), Ok(to)) = (inspect(from), inspect(to))
        && from.allowed()
        && from.digest == to.digest
    {
        to.trust();
    }
}

#[cfg(test)]
#[path = "git_trust_tests.rs"]
mod tests;
