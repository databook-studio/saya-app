//! "Export as Markdown…": the webview hands over text and a suggested name; the file's place is
//! chosen only in the native save dialog, which this process shows. The webview never sends a path.

use std::path::Path;

use tauri::{AppHandle, Runtime};

use crate::error::AppError;

/// The largest export; a bound far above any real chat, not a target.
pub const MAX_EXPORT_BYTES: usize = 8 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 80;

/// A plain `.md` file name for the dialog's suggestion: no separators or control characters.
pub fn suggested_name(raw: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .collect();
    let stem = cleaned.trim().trim_end_matches(".md").trim();
    let stem: String = stem.chars().take(MAX_NAME_CHARS).collect();
    let stem = stem.trim().trim_start_matches('.');
    match stem {
        "" => "Chat.md".into(),
        // Windows reads these as devices, whatever follows the dot.
        _ if crate::os::reserved(stem) => format!("Chat {stem}.md"),
        _ => format!("{stem}.md"),
    }
}

/// Writes the text to the path the user picked. Refuses text over the bound.
pub fn write_export(path: &Path, text: &str) -> Result<(), AppError> {
    if text.len() > MAX_EXPORT_BYTES {
        return Err(AppError::Storage("the chat is too large to export".into()));
    }
    std::fs::write(path, text).map_err(|_| AppError::Storage("could not save the file".into()))
}

/// Shows the save dialog and writes the file there. False when the user cancels.
#[tauri::command]
pub async fn export_markdown<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    text: String,
) -> Result<bool, AppError> {
    if text.len() > MAX_EXPORT_BYTES {
        return Err(AppError::Storage("the chat is too large to export".into()));
    }
    let suggestion = suggested_name(&name);
    tauri::async_runtime::spawn_blocking(move || {
        let picked = crate::dialog::file(&app)
            .set_title("Export chat")
            .set_file_name(suggestion)
            .add_filter("Markdown", &["md"])
            .blocking_save_file();
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(false);
        };
        write_export(&path, &text).map(|()| true)
    })
    .await
    .map_err(|_| AppError::Storage("the export did not finish".into()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_suggested_name_is_plain_and_bounded() {
        assert_eq!(suggested_name("Plan the launch"), "Plan the launch.md");
        assert_eq!(suggested_name("../../etc/passwd"), "etcpasswd.md");
        assert_eq!(suggested_name("a/b\\c:d*e?f"), "abcdef.md");
        assert_eq!(suggested_name("   "), "Chat.md");
        assert_eq!(suggested_name("notes.md"), "notes.md");
        assert_eq!(
            suggested_name(&"x".repeat(500)).chars().count(),
            MAX_NAME_CHARS + 3
        );
        assert_eq!(suggested_name("line\nbreak\u{0}"), "linebreak.md");
    }

    #[test]
    fn writes_the_text_to_the_chosen_path_and_refuses_an_oversized_one() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("chat.md");
        write_export(&file, "# Title\n").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "# Title\n");
        let big = "x".repeat(MAX_EXPORT_BYTES + 1);
        assert!(write_export(&dir.path().join("big.md"), &big).is_err());
        assert!(!dir.path().join("big.md").exists());
        // A path that cannot be written is an error, never a panic.
        assert!(write_export(&dir.path().join("missing/dir/x.md"), "x").is_err());
    }

    #[test]
    fn a_device_name_is_not_suggested_as_a_file_name() {
        for raw in ["CON", "nul", "com1", "LPT9", "aux.notes"] {
            let name = suggested_name(raw);
            assert!(name.starts_with("Chat "), "{raw} gave {name}");
        }
        assert_eq!(suggested_name("console"), "console.md");
    }
}
