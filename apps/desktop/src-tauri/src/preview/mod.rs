//! The browser preview: one extra, unprivileged webview laid over the right panel's body. Rust
//! creates it and Rust decides where it may go; the page it shows can call nothing in this app.

pub mod commands;
mod rect;
mod url;
mod view;

use std::sync::Mutex;

/// Serialises create/navigate so two quick calls cannot build the view twice.
#[derive(Default)]
pub struct PreviewState {
    pub(crate) gate: Mutex<()>,
}

/// The label of the preview webview. The capability file lists `main` only, so this label
/// matches no grant.
pub const PREVIEW_LABEL: &str = "preview";

#[cfg(test)]
mod tests {
    use super::PREVIEW_LABEL;

    fn capability() -> serde_json::Value {
        serde_json::from_str(include_str!("../../capabilities/default.json")).unwrap()
    }

    #[test]
    fn the_preview_webview_matches_no_capability() {
        let cap = capability();
        // `windows: ["main"]` would reach every webview inside the main window, the preview
        // included; the grant names the one webview and no remote origin.
        assert_eq!(cap["webviews"], serde_json::json!(["main"]));
        assert!(cap.get("windows").is_none());
        assert!(cap.get("remote").is_none());
        assert!(!cap.to_string().contains(PREVIEW_LABEL));
    }

    #[test]
    fn only_one_capability_file_exists() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/capabilities");
        let files: Vec<_> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .collect();
        assert_eq!(files, ["default.json"]);
    }

    #[test]
    fn the_app_page_may_not_frame_anything() {
        let conf = include_str!("../../tauri.conf.json");
        assert!(conf.contains("frame-src 'none'"));
        assert!(!conf.contains("localhost:*"));
    }
}
