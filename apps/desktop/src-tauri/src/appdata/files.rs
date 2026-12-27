//! Five named JSON files in one directory. The caller picks a name from a fixed list; it
//! never supplies a path, so nothing can point outside the directory.

use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::Path;

use crate::error::AppError;

/// Larger than any real list of chat names and folders; a bound, not a target.
pub const MAX_BYTES: usize = 512 * 1024;
/// Saved prompts: a full list is 100 of 16 KiB, and JSON can write a character as two bytes.
const MAX_PROMPTS_BYTES: usize = 4 * 1024 * 1024;

/// The files the webview may read and write.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Store {
    ChatMeta,
    AppState,
    /// The user's preferences (theme, notifications, defaults for new chats).
    Settings,
    /// Unsent message text, by chat. Text only, bounded, never logged.
    Drafts,
    /// Text the person saved to type again.
    Prompts,
}

impl Store {
    pub fn parse(name: &str) -> Result<Self, AppError> {
        match name {
            "chat-meta" => Ok(Self::ChatMeta),
            "app-state" => Ok(Self::AppState),
            "settings" => Ok(Self::Settings),
            "drafts" => Ok(Self::Drafts),
            "prompts" => Ok(Self::Prompts),
            _ => Err(AppError::Storage("unknown store".into())),
        }
    }

    fn file_name(self) -> &'static str {
        match self {
            Self::ChatMeta => "chat-meta.json",
            Self::AppState => "app-state.json",
            Self::Settings => "settings.json",
            Self::Drafts => "drafts.json",
            Self::Prompts => "prompts.json",
        }
    }

    fn max_bytes(self) -> usize {
        match self {
            Self::Prompts => MAX_PROMPTS_BYTES,
            _ => MAX_BYTES,
        }
    }
}

fn io(error: std::io::Error) -> AppError {
    AppError::Storage(error.kind().to_string())
}

/// The stored JSON text, or `None` when nothing was saved yet. A file over the bound is an error.
pub fn load(dir: &Path, store: Store) -> Result<Option<String>, AppError> {
    let file = match File::open(dir.join(store.file_name())) {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(io(error)),
    };
    let mut text = String::new();
    file.take(store.max_bytes() as u64 + 1)
        .read_to_string(&mut text)
        .map_err(io)?;
    if text.len() > store.max_bytes() {
        return Err(AppError::Storage("the saved file is too large".into()));
    }
    Ok(Some(text))
}

/// Replaces the file whole: write a sibling, flush it, rename over the old one. A crash leaves
/// either the old file or the new one, never half of each.
pub fn save(dir: &Path, store: Store, json: &str) -> Result<(), AppError> {
    if json.len() > store.max_bytes() {
        return Err(AppError::Storage("the value is too large".into()));
    }
    match serde_json::from_str::<serde_json::Value>(json) {
        Ok(serde_json::Value::Object(_)) => {}
        _ => return Err(AppError::Storage("the value is not a JSON object".into())),
    }
    fs::create_dir_all(dir).map_err(io)?;
    let target = dir.join(store.file_name());
    let temp = dir.join(format!("{}.tmp", store.file_name()));
    let mut file = File::create(&temp).map_err(io)?;
    file.write_all(json.as_bytes()).map_err(io)?;
    file.sync_all().map_err(io)?;
    drop(file);
    fs::rename(&temp, &target).map_err(io)
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TempDir(std::path::PathBuf);

    impl TempDir {
        fn new(tag: &str) -> Self {
            let nanos = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_or(0, |d| d.as_nanos());
            let path = std::env::temp_dir()
                .join(format!("saya-appdata-{tag}-{}-{nanos}", std::process::id()));
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn only_the_known_names_are_accepted() {
        assert_eq!(Store::parse("chat-meta"), Ok(Store::ChatMeta));
        assert_eq!(Store::parse("app-state"), Ok(Store::AppState));
        assert_eq!(Store::parse("settings"), Ok(Store::Settings));
        for name in [
            "",
            "../chat-meta",
            "chat-meta.json",
            "/etc/passwd",
            "other",
            "Settings",
            "settings.json",
            "../settings",
            "drafts.json",
            "Drafts",
            "settings\0",
        ] {
            assert!(Store::parse(name).is_err(), "{name}");
        }
    }

    #[test]
    fn settings_have_a_file_of_their_own_and_the_same_bounds() {
        let dir = TempDir::new("settings");
        save(&dir.0, Store::Settings, r#"{"theme":"dark"}"#).unwrap();
        assert_eq!(load(&dir.0, Store::ChatMeta), Ok(None));
        assert_eq!(
            load(&dir.0, Store::Settings).unwrap().as_deref(),
            Some(r#"{"theme":"dark"}"#)
        );
        assert!(dir.0.join("settings.json").exists());
        let big = format!(r#"{{"a":"{}"}}"#, "x".repeat(MAX_BYTES));
        assert!(save(&dir.0, Store::Settings, &big).is_err());
        assert!(save(&dir.0, Store::Settings, "[]").is_err());
    }

    #[test]
    fn unsent_drafts_have_a_file_of_their_own() {
        let dir = TempDir::new("drafts");
        let drafts = Store::parse("drafts").unwrap();
        save(&dir.0, drafts, r#"{"s1":"half a thought"}"#).unwrap();
        assert!(dir.0.join("drafts.json").exists());
        assert_eq!(load(&dir.0, Store::ChatMeta), Ok(None));
    }

    #[test]
    fn a_missing_file_loads_as_nothing() {
        let dir = TempDir::new("missing");
        assert_eq!(load(&dir.0, Store::ChatMeta), Ok(None));
    }

    #[test]
    fn saves_and_loads_back_and_creates_the_directory() {
        let dir = TempDir::new("roundtrip");
        let nested = dir.0.join("nested");
        save(&nested, Store::ChatMeta, r#"{"a":{"pinned":true}}"#).unwrap();
        assert_eq!(
            load(&nested, Store::ChatMeta).unwrap().as_deref(),
            Some(r#"{"a":{"pinned":true}}"#)
        );
        assert_eq!(load(&nested, Store::AppState), Ok(None));
    }

    #[test]
    fn a_second_save_replaces_the_first_and_leaves_no_temp_file() {
        let dir = TempDir::new("replace");
        save(&dir.0, Store::AppState, r#"{"recent":["/a"]}"#).unwrap();
        save(&dir.0, Store::AppState, r#"{"recent":[]}"#).unwrap();
        assert_eq!(
            load(&dir.0, Store::AppState).unwrap().as_deref(),
            Some(r#"{"recent":[]}"#)
        );
        let names: Vec<_> = fs::read_dir(&dir.0)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, ["app-state.json"]);
    }

    #[test]
    fn refuses_values_that_are_too_large_or_not_a_json_object() {
        let dir = TempDir::new("refuse");
        let big = format!(r#"{{"a":"{}"}}"#, "x".repeat(MAX_BYTES));
        assert!(save(&dir.0, Store::ChatMeta, &big).is_err());
        for bad in ["", "not json", "[1]", "\"s\"", "3", "null"] {
            assert!(save(&dir.0, Store::ChatMeta, bad).is_err(), "{bad}");
        }
        assert_eq!(load(&dir.0, Store::ChatMeta), Ok(None));
    }

    #[test]
    fn refuses_to_read_a_file_over_the_bound() {
        let dir = TempDir::new("bigfile");
        fs::create_dir_all(&dir.0).unwrap();
        fs::write(dir.0.join("chat-meta.json"), "x".repeat(MAX_BYTES + 1)).unwrap();
        assert!(load(&dir.0, Store::ChatMeta).is_err());
    }

    #[test]
    fn errors_name_the_kind_of_failure_and_never_the_content_or_path() {
        let dir = TempDir::new("secret-folder");
        fs::create_dir_all(&dir.0).unwrap();
        fs::write(dir.0.join("chat-meta.json"), vec![0xff, 0xfe]).unwrap();
        let message = load(&dir.0, Store::ChatMeta).unwrap_err().to_string();
        assert!(!message.contains("secret-folder"), "{message}");
    }

    #[test]
    fn saved_prompts_have_room_for_a_full_list_and_the_others_do_not_grow() {
        let dir = TempDir::new("prompts");
        assert_eq!(Store::parse("prompts"), Ok(Store::Prompts));
        // 100 prompts of 16 KiB each, every character written as two bytes of JSON.
        let full = format!("{{\"prompts\":\"{}\"}}", "\\n".repeat(100 * 16 * 1024));
        save(&dir.0, Store::Prompts, &full).unwrap();
        assert_eq!(load(&dir.0, Store::Prompts).unwrap(), Some(full.clone()));
        assert!(save(&dir.0, Store::Settings, &full).is_err());
        let over = format!("{{\"prompts\":\"{}\"}}", "x".repeat(4 * 1024 * 1024));
        assert!(save(&dir.0, Store::Prompts, &over).is_err());
    }
}
