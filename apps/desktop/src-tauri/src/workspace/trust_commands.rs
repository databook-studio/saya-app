//! What the Changes pane asks about a folder whose Git settings need trust. The page can ask
//! for the question; only the native dialog can answer it.

use std::path::Path;

use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::MessageDialogKind;

use super::commands::{Ws, blocking};
use super::git_commands::ask;
use super::git_trust::{self, Report};
use crate::error::AppError;
use crate::shown;

fn question(folder: &Path, report: &Report) -> String {
    let folder = shown::text(&folder.to_string_lossy(), 200);
    let listed = report.lines();
    if report.fits() {
        return format!(
            "These Git settings of {folder} can run programs on your computer:\n\n{listed}\n\n\
             Trust them only if you know where this folder came from. SAYA asks again if the settings \
             change, but the programs they point to can change later without SAYA asking again."
        );
    }
    format!(
        "{folder} has Git settings that can run programs, and they cannot all be shown here in \
         full, so SAYA will not offer to trust them. Read them in:\n{}\n\nThe first ones:\n\n{listed}",
        report.files().join("\n")
    )
}

/// The names of the settings that keep the app from using git here; empty when nothing does.
#[tauri::command]
pub async fn git_trust_blocked(cwd: String, ws: Ws<'_>) -> Result<Vec<String>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || {
        let report = git_trust::inspect(&root)?;
        Ok(if report.allowed() {
            Vec::new()
        } else {
            report.names()
        })
    })
    .await
}

/// Asks the user to trust the folder's settings as they are now. False when declined.
#[tauri::command]
pub async fn git_trust_grant<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    ws: Ws<'_>,
) -> Result<bool, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || {
        let report = git_trust::inspect(&root)?;
        if report.allowed() {
            return Ok(true);
        }
        if !report.fits() {
            crate::dialog::message(&app, question(&root, &report))
                .title("These Git settings cannot be trusted here")
                .kind(MessageDialogKind::Warning)
                .blocking_show();
            return Ok(false);
        }
        let title = "Trust this folder's Git settings?";
        if !ask(&app, title, question(&root, &report), "Trust") {
            return Ok(false);
        }
        report.trust();
        Ok(true)
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::workspace::git_exec::test_support::{git, repo};

    #[test]
    fn more_settings_than_fit_are_said_first_and_cannot_be_trusted() {
        let d = repo();
        for i in 0..13 {
            git(d.path(), &["config", &format!("filter.f{i}.clean"), "cat"]);
        }
        let report = git_trust::inspect(d.path()).unwrap();
        assert!(!report.fits());
        let asked = question(d.path(), &report);
        let said = asked.find("will not offer to trust").unwrap();
        assert!(said < asked.find("filter.f0.clean").unwrap(), "{asked}");
        assert!(include_str!("trust_commands.rs").contains("if !report.fits() {"));
    }
}

#[cfg(test)]
mod long_values {
    use super::*;
    use crate::workspace::git_exec::test_support::{git, repo};

    #[test]
    fn a_value_too_long_to_show_cannot_be_trusted_and_the_file_is_named() {
        let d = repo();
        let root = crate::os::canonical(d.path()).unwrap();
        let value = format!("cat {}; true", "a".repeat(600));
        git(&root, &["config", "filter.x.clean", &value]);
        let report = git_trust::inspect(&root).unwrap();
        assert!(!report.fits());
        let asked = question(&root, &report);
        assert!(asked.contains("will not offer to trust"), "{asked}");
        let file = root.join(".git").join("config");
        assert!(asked.contains(file.to_str().unwrap()), "{asked}");
    }

    #[test]
    fn a_short_value_can_still_be_trusted() {
        let d = repo();
        git(d.path(), &["config", "filter.x.clean", "cat"]);
        assert!(git_trust::inspect(d.path()).unwrap().fits());
    }
}

#[cfg(test)]
mod words {
    use super::*;
    use crate::workspace::git_exec::test_support::{git, repo};

    #[test]
    fn trust_says_that_the_programs_can_change_later() {
        let d = repo();
        git(d.path(), &["config", "filter.x.clean", "./clean.sh"]);
        let report = git_trust::inspect(d.path()).unwrap();
        let asked = question(d.path(), &report);
        assert!(
            asked.contains("can change later without SAYA asking again"),
            "{asked}"
        );
    }
}
