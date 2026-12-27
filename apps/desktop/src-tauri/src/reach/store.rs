//! What the shell must know before the page has loaded, in a small file of its own.

use std::fs::File;
use std::io::Read as _;
use std::path::Path;

use serde::{Deserialize, Serialize};

pub const FILE: &str = "reach.json";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Saved {
    /// The system-wide shortcut, when the user turned it on.
    pub shortcut: Option<String>,
    /// Whether the tray icon was last shown.
    pub tray_shown: bool,
    /// Closing the window hides it and leaves SAYA running.
    pub keep_running: bool,
    /// The user has been told, once, where SAYA goes then.
    pub told_where: bool,
}

/// Far more than the file can need.
const CAP: u64 = 4096;

/// A missing or unreadable file means everything is off.
pub fn load(dir: &Path) -> Saved {
    let mut text = String::new();
    File::open(dir.join(FILE))
        .and_then(|file| file.take(CAP + 1).read_to_string(&mut text))
        .ok()
        .filter(|read| *read as u64 <= CAP)
        .and_then(|_| serde_json::from_str(&text).ok())
        .unwrap_or_default()
}

pub fn save(dir: &Path, saved: &Saved) -> std::io::Result<()> {
    std::fs::create_dir_all(dir)?;
    let part = dir.join(format!("{FILE}.tmp"));
    std::fs::write(&part, serde_json::to_vec(saved)?)?;
    std::fs::rename(part, dir.join(FILE))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_what_was_saved() {
        let dir = tempfile::tempdir().unwrap();
        let saved = Saved {
            shortcut: Some("Control+KeyJ".into()),
            tray_shown: true,
            keep_running: true,
            told_where: true,
        };
        save(&dir.path().join("made-on-first-save"), &saved).unwrap();
        assert_eq!(load(&dir.path().join("made-on-first-save")), saved);
    }

    #[test]
    fn is_all_off_when_missing_broken_or_huge() {
        let dir = tempfile::tempdir().unwrap();
        assert_eq!(load(dir.path()), Saved::default());
        std::fs::write(dir.path().join(FILE), "not json").unwrap();
        assert_eq!(load(dir.path()), Saved::default());
        let huge = format!("{{\"tray_shown\":true}}{}", " ".repeat(20_000));
        std::fs::write(dir.path().join(FILE), huge).unwrap();
        assert_eq!(load(dir.path()), Saved::default());
    }
}
