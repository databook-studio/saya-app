//! Commands behind the Changes pane's actions and the per-chat worktree. Each resolves its
//! folder through `Roots` first; destructive ones (discard, remove a worktree) ask in a
//! native dialog the webview cannot answer.

use std::path::Path;
use std::sync::Arc;

use tauri::{AppHandle, Manager as _, Runtime};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};

use super::commands::{Ws, blocking};
use super::git_write::{self, Commit};
use super::worktree::{self, Created, Unsaved};
use super::worktree_record::Record;
use crate::error::AppError;

#[tauri::command]
pub async fn git_stage(cwd: String, paths: Vec<String>, ws: Ws<'_>) -> Result<(), AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::stage(&root, &paths)).await
}

#[tauri::command]
pub async fn git_unstage(cwd: String, paths: Vec<String>, ws: Ws<'_>) -> Result<(), AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::unstage(&root, &paths)).await
}

#[tauri::command]
pub async fn git_stage_all(cwd: String, ws: Ws<'_>) -> Result<(), AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::stage_all(&root)).await
}

#[tauri::command]
pub async fn git_commit(cwd: String, message: String, ws: Ws<'_>) -> Result<Commit, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::commit(&root, &message)).await
}

#[tauri::command]
pub async fn git_last_commit(cwd: String, ws: Ws<'_>) -> Result<Option<Commit>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || Ok(git_write::last_commit(&root))).await
}

#[tauri::command]
pub async fn git_new_branch(cwd: String, name: String, ws: Ws<'_>) -> Result<String, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::new_branch(&root, &name)).await
}

#[tauri::command]
pub async fn git_branches(cwd: String, ws: Ws<'_>) -> Result<Vec<String>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::branches(&root)).await
}

/// Switches to an existing local branch; refused when the tree has uncommitted changes. The
/// webview also keeps this unavailable while a turn is running.
#[tauri::command]
pub async fn git_switch(cwd: String, branch: String, ws: Ws<'_>) -> Result<String, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git_write::switch(&root, &branch)).await
}

pub(super) fn ask<R: Runtime>(app: &AppHandle<R>, title: &str, body: String, yes: &str) -> bool {
    crate::dialog::message(app, body)
        .title(title)
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            yes.into(),
            "Cancel".into(),
        ))
        .blocking_show()
}

/// Puts one tracked file back to HEAD after a native confirmation. False when declined.
#[tauri::command]
pub async fn git_discard<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    path: String,
    ws: Ws<'_>,
) -> Result<bool, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || {
        let named = crate::shown::text(&path, 200);
        let body = format!("Discard all changes to {named}?\n\nThis cannot be undone.");
        if !ask(&app, "Discard changes?", body, "Discard") {
            return Ok(false);
        }
        git_write::discard(&root, &path).map(|()| true)
    })
    .await
}

#[tauri::command]
pub async fn worktree_create<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    hint: Option<String>,
    ws: Ws<'_>,
) -> Result<Created, AppError> {
    let repo = ws.roots.workspace(&cwd)?;
    let ws = Arc::clone(&ws);
    let base = app
        .path()
        .app_data_dir()
        .map_err(|_| AppError::Workspace("the app data folder is unavailable".into()))?;
    blocking(move || {
        worktree::create(
            &base,
            &repo,
            hint.as_deref().unwrap_or(""),
            &ws.worktrees,
            &ws.roots,
        )
    })
    .await
}

#[tauri::command]
pub async fn worktree_list(ws: Ws<'_>) -> Result<Vec<Record>, AppError> {
    Ok(ws.worktrees.all())
}

fn unsaved_text(u: &Unsaved) -> String {
    let mut parts = Vec::new();
    if u.changed_files > 0 {
        parts.push(format!(
            "{} file(s) with uncommitted changes",
            u.changed_files
        ));
    }
    if u.unmerged_commits > 0 {
        parts.push(format!(
            "{} commit(s) that are on no other branch",
            u.unmerged_commits
        ));
    }
    format!(
        "This worktree still has {}. Removing it deletes them for good.",
        parts.join(" and ")
    )
}

/// Removes a worktree the app made, and its branch, after native confirmations: always one,
/// and a second when something would be lost. False when the user declined.
#[tauri::command]
pub async fn worktree_remove<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    ws: Ws<'_>,
) -> Result<bool, AppError> {
    let real = ws.roots.workspace(&path)?;
    let ws = Arc::clone(&ws);
    blocking(move || {
        let record = ws
            .worktrees
            .find(&real)
            .ok_or_else(|| AppError::Denied("the app did not create that worktree".into()))?;
        let ignored = worktree::holds(Path::new(&record.path), &ws.worktrees)
            .map(|u| worktree::ignored_text(&u))
            .unwrap_or_default();
        let first = format!(
            "Remove the worktree on branch {}?\n\nThe branch is deleted with it. {ignored}",
            crate::shown::text(&record.branch, 80)
        );
        if !ask(&app, "Remove worktree?", first, "Remove") {
            return Ok(false);
        }
        worktree::remove(Path::new(&record.path), &ws.worktrees, |unsaved| {
            ask(
                &app,
                "Remove anyway?",
                unsaved_text(unsaved),
                "Remove anyway",
            )
        })
    })
    .await
}

/// A copy the app recorded, by the folder the page names. The record is Rust's own, so a copy
/// whose folder is no longer an open workspace can still be looked into and removed.
fn copy_of(ws: &Ws<'_>, path: &str) -> Result<Record, AppError> {
    let real = crate::os::canonical(path)
        .map_err(|_| AppError::NotFound("the folder does not exist".into()))?;
    worktree::record(&real, &ws.worktrees)
}

/// What a copy holds that exists nowhere else.
#[tauri::command]
pub async fn worktree_state(path: String, ws: Ws<'_>) -> Result<Unsaved, AppError> {
    let record = copy_of(&ws, &path)?;
    let ws = Arc::clone(&ws);
    blocking(move || worktree::holds(Path::new(&record.path), &ws.worktrees)).await
}

/// Removes a copy and its branch, after a native question, only when nothing would be lost.
/// False when the user declined or the copy holds work.
#[tauri::command]
pub async fn worktree_remove_clean<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    ws: Ws<'_>,
) -> Result<bool, AppError> {
    let record = copy_of(&ws, &path)?;
    let ws = Arc::clone(&ws);
    blocking(move || {
        let held = worktree::holds(Path::new(&record.path), &ws.worktrees)?;
        let question = format!(
            "Remove the copy on branch {}?\n\nThe branch is deleted with it. {}",
            crate::shown::text(&record.branch, 80),
            worktree::ignored_text(&held)
        );
        if !ask(&app, "Remove the copy?", question, "Remove") {
            return Ok(false);
        }
        worktree::remove_clean(Path::new(&record.path), &ws.worktrees)
    })
    .await
}

/// Shows a recorded copy in the file manager.
#[tauri::command]
pub async fn worktree_reveal(path: String, ws: Ws<'_>) -> Result<(), AppError> {
    let record = copy_of(&ws, &path)?;
    tauri_plugin_opener::reveal_item_in_dir(record.path)
        .map_err(|_| AppError::Workspace("could not reveal it".into()))
}

#[cfg(test)]
#[path = "git_commands_tests.rs"]
mod tests;
