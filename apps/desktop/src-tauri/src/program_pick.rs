//! The native file chooser for an MCP server's program. It only returns the path: nothing is
//! started, and no access to the file or its folder is given.

use tauri::{AppHandle, Runtime};

use crate::error::AppError;

#[tauri::command]
pub async fn pick_program<R: Runtime>(app: AppHandle<R>) -> Result<Option<String>, AppError> {
    tauri::async_runtime::spawn_blocking(move || {
        let picked = crate::dialog::file(&app)
            .set_title("Choose the program")
            .blocking_pick_file();
        picked
            .and_then(|p| p.into_path().ok())
            .map(|path| path.to_string_lossy().into_owned())
    })
    .await
    .map_err(|_| AppError::NotFound("the file chooser failed".into()))
}
