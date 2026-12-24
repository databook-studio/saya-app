//! The commands the webview may call for the app's own files and the badge.

use tauri::{AppHandle, Manager, Runtime};

use super::files::{self, Store};
use crate::error::AppError;

/// The largest number shown on the badge; anything above is shown as this.
pub const MAX_BADGE: u32 = 999;

fn data_dir<R: Runtime>(app: &AppHandle<R>) -> Result<std::path::PathBuf, AppError> {
    app.path()
        .app_data_dir()
        .map_err(|_| AppError::Storage("no app data folder".into()))
}

/// The saved JSON text of one of the app's files, or `None` before the first save.
#[tauri::command]
pub async fn app_store_load<R: Runtime>(
    app: AppHandle<R>,
    name: String,
) -> Result<Option<String>, AppError> {
    let store = Store::parse(&name)?;
    let dir = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || files::load(&dir, store))
        .await
        .map_err(|_| AppError::Storage("the read did not finish".into()))?
}

/// Replaces one of the app's files with a JSON object, atomically and within a size bound.
#[tauri::command]
pub async fn app_store_save<R: Runtime>(
    app: AppHandle<R>,
    name: String,
    json: String,
) -> Result<(), AppError> {
    let store = Store::parse(&name)?;
    let dir = data_dir(&app)?;
    tauri::async_runtime::spawn_blocking(move || files::save(&dir, store, &json))
        .await
        .map_err(|_| AppError::Storage("the write did not finish".into()))?
}

/// Sets the dock or taskbar badge to the number of chats that need the user; 0 clears it.
#[tauri::command]
pub async fn app_set_badge<R: Runtime>(app: AppHandle<R>, count: u32) -> Result<(), AppError> {
    let window =
        crate::main_window::get(&app).ok_or_else(|| AppError::Storage("no window".into()))?;
    let value = (count > 0).then(|| i64::from(count.min(MAX_BADGE)));
    // Not every platform has a badge; the app works the same without it.
    let _ = window.set_badge_count(value);
    Ok(())
}
