//! The saved workspace roots: a Rust-owned JSON file in the app data dir. The webview has
//! no command that reads or writes it.

use std::fs;
use std::path::{Path, PathBuf};

use super::guard::MAX_ROOTS;

/// Roots from the file: canonical existing directories only, at most `MAX_ROOTS`.
pub fn load(file: &Path) -> Vec<PathBuf> {
    let Ok(text) = fs::read_to_string(file) else {
        return Vec::new();
    };
    let Ok(listed) = serde_json::from_str::<Vec<String>>(&text) else {
        return Vec::new();
    };
    let mut roots: Vec<PathBuf> = Vec::new();
    for item in listed {
        if let Ok(real) = crate::os::canonical(&item)
            && real.is_dir()
            && real.parent().is_some()
            && !roots.contains(&real)
        {
            roots.push(real);
        }
    }
    roots.truncate(MAX_ROOTS);
    roots
}

/// Writes the roots atomically (temp file, then rename). Failures are not fatal: access
/// still works for this run, and the user is asked again next time.
pub fn save(file: &Path, roots: &[PathBuf]) {
    let listed: Vec<String> = roots
        .iter()
        .map(|p| p.to_string_lossy().into_owned())
        .collect();
    let Ok(json) = serde_json::to_string(&listed) else {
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

#[cfg(test)]
#[path = "persist_tests.rs"]
mod tests;
