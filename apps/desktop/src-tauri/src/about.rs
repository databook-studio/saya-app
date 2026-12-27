//! What the app says about itself in Settings > About: its version, the engine it bundles (from
//! `engine.lock`, read at build time) and whether this is a development or release build.

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Runtime};

/// The pinned engine lock, embedded so the page needs no file access to show it.
const ENGINE_LOCK: &str = include_str!("../../../../engine.lock");

#[derive(Debug, Deserialize)]
struct Lock {
    version: Option<String>,
    commit: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AppAbout {
    pub app_version: String,
    pub engine_version: Option<String>,
    pub engine_commit: Option<String>,
    pub build: &'static str,
    pub system: String,
}

/// The facts for one app version and lock text. A lock that cannot be read names no engine.
pub fn about_from(app_version: &str, lock: &str, debug: bool) -> AppAbout {
    let lock: Option<Lock> = serde_json::from_str(lock).ok();
    let clean = |value: Option<String>| value.filter(|v| !v.is_empty() && v.len() <= 64);
    AppAbout {
        app_version: app_version.to_string(),
        engine_version: clean(lock.as_ref().and_then(|l| l.version.clone())),
        engine_commit: clean(lock.and_then(|l| l.commit)),
        build: if debug { "debug" } else { "release" },
        system: crate::system::described(),
    }
}

/// The app, engine and build facts for the About page.
#[tauri::command]
pub async fn app_about<R: Runtime>(app: AppHandle<R>) -> AppAbout {
    about_from(
        &app.package_info().version.to_string(),
        ENGINE_LOCK,
        cfg!(debug_assertions),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_engine_version_and_commit_from_the_lock() {
        let about = about_from("0.1.0", r#"{"version":"0.5.8","commit":"b0876d26"}"#, false);
        assert_eq!(about.app_version, "0.1.0");
        assert_eq!(about.engine_version.as_deref(), Some("0.5.8"));
        assert_eq!(about.engine_commit.as_deref(), Some("b0876d26"));
        assert_eq!(about.build, "release");
    }

    #[test]
    fn names_no_engine_for_a_lock_it_cannot_read() {
        for lock in ["", "not json", "[]", r#"{"version":"","commit":7}"#] {
            let about = about_from("0.1.0", lock, true);
            assert_eq!(about.engine_version, None, "{lock}");
            assert_eq!(about.engine_commit, None, "{lock}");
            assert_eq!(about.build, "debug");
        }
    }

    #[test]
    fn the_embedded_lock_names_the_pinned_engine() {
        let about = about_from("0", ENGINE_LOCK, true);
        assert!(about.engine_version.is_some());
        assert!(about.engine_commit.is_some());
    }
}
