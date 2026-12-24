//! "Export as Markdown…" and "Save as CSV": the webview hands over text and a suggested name; the file's place is
//! chosen only in the native save dialog, which this process shows. The webview never sends a path.

use std::path::Path;

use tauri::{AppHandle, Runtime, WebviewWindow};

use crate::error::AppError;

/// The largest export; a bound far above any real chat, not a target.
pub const MAX_EXPORT_BYTES: usize = 8 * 1024 * 1024;
const MAX_NAME_CHARS: usize = 80;

/// What can be exported: the file's ending, the dialog's words, and the name when none is left.
struct Kind {
    ending: &'static str,
    title: &'static str,
    filter: &'static str,
}

const MARKDOWN: Kind = Kind {
    ending: "md",
    title: "Export chat",
    filter: "Markdown",
};
const CSV: Kind = Kind {
    ending: "csv",
    title: "Save table",
    filter: "CSV",
};
const SVG: Kind = Kind {
    ending: "svg",
    title: "Save diagram",
    filter: "SVG picture",
};
const PNG: Kind = Kind {
    ending: "png",
    title: "Save diagram",
    filter: "PNG picture",
};

/// A diagram's kind, by the name's ending, when the content is that kind of file.
fn picture(name: &str, data: &[u8]) -> Result<Kind, AppError> {
    let kind = match () {
        _ if name.ends_with(".svg") && data.starts_with(b"<svg ") => SVG,
        _ if name.ends_with(".png") && data.starts_with(b"\x89PNG\r\n\x1a\n") => PNG,
        _ => return Err(AppError::Storage("that is not a picture".into())),
    };
    Ok(kind)
}

/// A plain file name with this ending for the dialog's suggestion: no separators or control characters.
pub fn suggested_name(raw: &str, ending: &str) -> String {
    let cleaned: String = raw
        .chars()
        .filter(|c| {
            !c.is_control() && !matches!(c, '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|')
        })
        .collect();
    let dotted = format!(".{ending}");
    let fallback = match ending {
        "md" => "Chat",
        "csv" => "Table",
        _ => "Diagram",
    };
    let stem = cleaned.trim().trim_end_matches(&dotted).trim();
    let stem: String = stem.chars().take(MAX_NAME_CHARS).collect();
    let stem = stem.trim().trim_start_matches('.');
    match stem {
        "" => format!("{fallback}{dotted}"),
        // Windows reads these as devices, whatever follows the dot.
        _ if crate::os::reserved(stem) => format!("{fallback} {stem}{dotted}"),
        _ => format!("{stem}{dotted}"),
    }
}

/// Writes the text to the path the user picked. Refuses text over the bound.
pub fn write_export(path: &Path, content: &[u8]) -> Result<(), AppError> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err(AppError::Storage("that is too large to save".into()));
    }
    std::fs::write(path, content).map_err(|_| AppError::Storage("could not save the file".into()))
}

/// Shows the save dialog and writes the file there. False when the user cancels.
async fn save<R: Runtime>(
    app: AppHandle<R>,
    kind: Kind,
    name: String,
    content: Vec<u8>,
) -> Result<bool, AppError> {
    if content.len() > MAX_EXPORT_BYTES {
        return Err(AppError::Storage("that is too large to save".into()));
    }
    let suggestion = suggested_name(&name, kind.ending);
    tauri::async_runtime::spawn_blocking(move || {
        let picked = crate::dialog::file(&app)
            .set_title(kind.title)
            .set_file_name(suggestion)
            .add_filter(kind.filter, &[kind.ending])
            .blocking_save_file();
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(false);
        };
        write_export(&path, &content).map(|()| true)
    })
    .await
    .map_err(|_| AppError::Storage("the export did not finish".into()))?
}

#[tauri::command]
pub async fn export_markdown<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    text: String,
) -> Result<bool, AppError> {
    save(app, MARKDOWN, name, text.into_bytes()).await
}

#[tauri::command]
pub async fn export_csv<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    text: String,
) -> Result<bool, AppError> {
    save(app, CSV, name, text.into_bytes()).await
}

#[tauri::command]
pub async fn export_picture<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    data: Vec<u8>,
) -> Result<bool, AppError> {
    let kind = picture(&name, &data)?;
    save(app, kind, name, data).await
}

/// Opens the system's print panel for this window; saving a PDF is one of its choices. The page
/// lays out what is printed, and nothing is written without the user's choice in that panel.
#[tauri::command]
pub async fn print_window<R: Runtime>(window: WebviewWindow<R>) -> Result<(), AppError> {
    window
        .print()
        .map_err(|_| AppError::Storage("could not open the print panel".into()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_suggested_name_is_plain_and_bounded() {
        assert_eq!(
            suggested_name("Plan the launch", "md"),
            "Plan the launch.md"
        );
        assert_eq!(suggested_name("../../etc/passwd", "md"), "etcpasswd.md");
        assert_eq!(suggested_name("a/b\\c:d*e?f", "md"), "abcdef.md");
        assert_eq!(suggested_name("   ", "md"), "Chat.md");
        assert_eq!(suggested_name("notes.md", "md"), "notes.md");
        assert_eq!(
            suggested_name(&"x".repeat(500), "md").chars().count(),
            MAX_NAME_CHARS + 3
        );
        assert_eq!(suggested_name("line\nbreak\u{0}", "md"), "linebreak.md");
    }

    #[test]
    fn a_table_is_suggested_as_csv_and_written_byte_for_byte() {
        assert_eq!(suggested_name("Table.csv", "csv"), "Table.csv");
        assert_eq!(suggested_name("../a.md", "csv"), "a.md.csv");
        assert_eq!(suggested_name(" ", "csv"), "Table.csv");
        assert_eq!(suggested_name("con", "csv"), "Table con.csv");
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("t.csv");
        write_export(&file, "\u{feff}a,b\r\n".as_bytes()).unwrap();
        assert_eq!(std::fs::read(&file).unwrap(), b"\xef\xbb\xbfa,b\r\n");
    }

    #[test]
    fn writes_the_text_to_the_chosen_path_and_refuses_an_oversized_one() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("chat.md");
        write_export(&file, b"# Title\n").unwrap();
        assert_eq!(std::fs::read_to_string(&file).unwrap(), "# Title\n");
        let big = "x".repeat(MAX_EXPORT_BYTES + 1);
        assert!(write_export(&dir.path().join("big.md"), big.as_bytes()).is_err());
        assert!(!dir.path().join("big.md").exists());
        // A path that cannot be written is an error, never a panic.
        assert!(write_export(&dir.path().join("missing/dir/x.md"), b"x").is_err());
    }

    #[test]
    fn only_a_picture_is_saved_as_one() {
        assert_eq!(
            picture("Diagram.svg", b"<svg xmlns=").unwrap().ending,
            "svg"
        );
        assert_eq!(
            picture("a.png", b"\x89PNG\r\n\x1a\n..").unwrap().ending,
            "png"
        );
        for (name, data) in [
            ("a.svg", &b"<html>"[..]),
            ("a.png", b"<svg "),
            ("a.sh", b"<svg "),
            ("a", b""),
        ] {
            assert!(picture(name, data).is_err(), "{name}");
        }
        assert_eq!(suggested_name(" ", "png"), "Diagram.png");
    }

    #[test]
    fn a_device_name_is_not_suggested_as_a_file_name() {
        for raw in ["CON", "nul", "com1", "LPT9", "aux.notes"] {
            let name = suggested_name(raw, "md");
            assert!(name.starts_with("Chat "), "{raw} gave {name}");
        }
        assert_eq!(suggested_name("console", "md"), "console.md");
    }
}
