//! The workspace commands the webview may call. Each resolves its path through `Roots`
//! first, runs blocking work off the async threads and returns `AppError`.

use std::path::Path;
use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter as _, Runtime, State};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};

use super::pty::{Sink, login_shell};
use super::{WorkspaceState, files, git, instructions, open};
use crate::error::AppError;

pub const EVENT_PTY_DATA: &str = "pty://data";
pub const EVENT_PTY_EXIT: &str = "pty://exit";

pub(super) type Ws<'a> = State<'a, Arc<WorkspaceState>>;

pub(crate) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, AppError> + Send + 'static,
) -> Result<T, AppError> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| AppError::Workspace("the task failed".into()))?
}

/// Shows the native folder chooser (in Rust, so the webview cannot answer it), records the
/// chosen folder as a workspace root and returns it; None when the user cancels.
#[tauri::command]
pub async fn pick_workspace<R: Runtime>(
    app: AppHandle<R>,
    ws: Ws<'_>,
) -> Result<Option<String>, AppError> {
    let ws = Arc::clone(&ws);
    blocking(move || {
        let picked = crate::dialog::file(&app)
            .set_title("Choose a working folder")
            .blocking_pick_folder();
        let Some(path) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        let real = ws.roots.grant(&path)?;
        Ok(Some(real.to_string_lossy().into_owned()))
    })
    .await
}

/// Access to a folder the app does not know yet (a restored chat, a session from another
/// folder). True when it already is a workspace; otherwise a native question names the
/// folder and only the user's "Open folder" records it. False when declined, or when
/// another question is already showing.
#[tauri::command]
pub async fn workspace_request<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    ws: Ws<'_>,
) -> Result<bool, AppError> {
    let ws = Arc::clone(&ws);
    blocking(move || {
        ws.roots.request_with(Path::new(&folder), |real| {
            crate::dialog::message(
                &app,
                format!(
                    "SAYA wants to read and run commands in this folder:\n\n{}",
                    crate::shown::text(&real.to_string_lossy(), 300)
                ),
            )
            .title("Open folder?")
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                "Open folder".into(),
                "Cancel".into(),
            ))
            .blocking_show()
        })
    })
    .await
}

#[tauri::command]
pub async fn files_list(cwd: String, dir: String, ws: Ws<'_>) -> Result<files::Listing, AppError> {
    let path = ws.roots.resolve(&cwd, &dir)?;
    blocking(move || {
        if path.is_dir() {
            Ok(files::list_dir(&path))
        } else {
            Err(AppError::Workspace("not a folder".into()))
        }
    })
    .await
}

#[tauri::command]
pub async fn files_read(cwd: String, path: String, ws: Ws<'_>) -> Result<files::Content, AppError> {
    let path = ws.roots.resolve(&cwd, &path)?;
    blocking(move || files::read_file(&path)).await
}

#[tauri::command]
pub async fn files_search(
    cwd: String,
    query: String,
    limit: usize,
    ws: Ws<'_>,
) -> Result<Vec<String>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || Ok(files::search(&root, &query, limit))).await
}

#[tauri::command]
pub async fn git_branch(cwd: String, ws: Ws<'_>) -> Result<Option<String>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || Ok(git::branch(&root))).await
}

#[tauri::command]
pub async fn git_status(cwd: String, ws: Ws<'_>) -> Result<git::Status, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || git::status(&root)).await
}

#[tauri::command]
pub async fn git_diff(
    cwd: String,
    path: String,
    untracked: bool,
    ws: Ws<'_>,
) -> Result<git::Diff, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    if untracked {
        ws.roots.resolve(&cwd, &path)?; // an untracked file exists and stays inside the folder
    }
    blocking(move || git::diff(&root, &path, untracked)).await
}

#[tauri::command]
pub async fn instruction_files(cwd: String, ws: Ws<'_>) -> Result<Vec<String>, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    blocking(move || Ok(instructions::instruction_files(&root))).await
}

#[tauri::command]
pub async fn reveal_path(path: String, ws: Ws<'_>) -> Result<(), AppError> {
    let real = ws.roots.resolve_absolute(&path)?;
    tauri_plugin_opener::reveal_item_in_dir(real)
        .map_err(|_| AppError::Workspace("could not reveal it".into()))
}

/// Opens a file with the OS default app, unless it could launch a program.
#[tauri::command]
pub async fn open_in_editor(path: String, ws: Ws<'_>) -> Result<(), AppError> {
    let real = ws.roots.resolve_absolute(&path)?;
    if !open::is_safe_to_open(&real) {
        return Err(AppError::Denied(
            "that kind of file is not opened from here".into(),
        ));
    }
    tauri_plugin_opener::open_path(real, None::<&str>)
        .map_err(|_| AppError::Workspace("could not open it".into()))
}

#[derive(Clone, Serialize)]
struct PtyData {
    id: String,
    data: String,
}

#[derive(Clone, Serialize)]
struct PtyExit {
    id: String,
}

struct TauriSink<R: Runtime>(AppHandle<R>);

impl<R: Runtime> Sink for TauriSink<R> {
    fn data(&self, id: &str, data: String) {
        let _ = self.0.emit(
            EVENT_PTY_DATA,
            PtyData {
                id: id.into(),
                data,
            },
        );
    }
    fn exit(&self, id: &str) {
        let _ = self.0.emit(EVENT_PTY_EXIT, PtyExit { id: id.into() });
    }
}

/// Opens a terminal tab running the login shell in a workspace folder; returns its id.
#[tauri::command]
pub async fn pty_open<R: Runtime>(
    app: AppHandle<R>,
    cwd: String,
    cols: u16,
    rows: u16,
    ws: Ws<'_>,
) -> Result<String, AppError> {
    let root = ws.roots.workspace(&cwd)?;
    let terminals = Arc::clone(&ws.terminals);
    blocking(move || terminals.open(&root, cols, rows, &login_shell(), Arc::new(TauriSink(app))))
        .await
}

#[tauri::command]
pub async fn pty_write(id: String, data: String, ws: Ws<'_>) -> Result<(), AppError> {
    ws.terminals.write(&id, &data)
}

#[tauri::command]
pub async fn pty_resize(id: String, cols: u16, rows: u16, ws: Ws<'_>) -> Result<(), AppError> {
    ws.terminals.resize(&id, cols, rows)
}

#[tauri::command]
pub async fn pty_close(id: String, ws: Ws<'_>) -> Result<(), AppError> {
    ws.terminals.close(&id);
    Ok(())
}

#[cfg(test)]
#[path = "commands_tests.rs"]
mod tests;
