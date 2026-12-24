//! Dev-only end-to-end check: with `SAYA_APP_SMOKE=<existing folder>` in a debug build the
//! frontend runs initialize + session/new against the real engine without any UI and then
//! asks the shell to exit with the result. Release builds ignore the variable.

use serde::Serialize;
use std::path::PathBuf;
use tauri::{AppHandle, Runtime};

use crate::error::AppError;

pub const SMOKE_ENV: &str = "SAYA_APP_SMOKE";
const MAX_REPORT_BYTES: usize = 8 * 1024;

#[derive(Serialize)]
pub struct SmokeConfig {
    pub cwd: String,
}

/// The folder the smoke run uses for `session/new`, or `None` when smoke mode is off.
pub fn smoke_cwd(value: Option<String>, enabled: bool) -> Option<PathBuf> {
    if !enabled {
        return None;
    }
    let path = PathBuf::from(value?);
    (path.is_absolute() && path.is_dir()).then_some(path)
}

#[tauri::command]
pub async fn smoke_config() -> Result<Option<SmokeConfig>, AppError> {
    let cwd = smoke_cwd(std::env::var(SMOKE_ENV).ok(), cfg!(debug_assertions));
    Ok(cwd.map(|p| SmokeConfig {
        cwd: p.to_string_lossy().into_owned(),
    }))
}

/// Prints the report (lifecycle facts only), and exits the app.
#[tauri::command]
pub async fn smoke_finish<R: Runtime>(
    ok: bool,
    report: String,
    app: AppHandle<R>,
) -> Result<(), AppError> {
    if smoke_cwd(std::env::var(SMOKE_ENV).ok(), cfg!(debug_assertions)).is_none() {
        return Err(AppError::Smoke("smoke mode is not enabled".into()));
    }
    let mut end = report.len().min(MAX_REPORT_BYTES);
    while !report.is_char_boundary(end) {
        end -= 1;
    }
    println!(
        "SAYA_SMOKE {}\n{}",
        if ok { "ok" } else { "failed" },
        &report[..end]
    );
    // No explicit stop: exiting runs the same quit path a user's Cmd+Q does, which must
    // kill the engine. The smoke run is what proves that.
    app.exit(if ok { 0 } else { 1 });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn smoke_is_off_unless_enabled_and_pointing_at_a_real_absolute_folder() {
        let tmp = std::env::temp_dir();
        let tmp = tmp.to_string_lossy().into_owned();
        assert_eq!(smoke_cwd(Some(tmp.clone()), false), None);
        assert_eq!(smoke_cwd(None, true), None);
        assert_eq!(smoke_cwd(Some("relative/dir".into()), true), None);
        assert_eq!(
            smoke_cwd(Some("/definitely/not/a/folder".into()), true),
            None
        );
        assert_eq!(smoke_cwd(Some(tmp.clone()), true), Some(PathBuf::from(tmp)));
    }
}
