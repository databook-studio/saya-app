//! The two commands the webview calls for the menu-bar icon.

use std::sync::Arc;

use tauri::{AppHandle, State, Wry};

use super::{Tray, TrayState};
use crate::error::AppError;

/// Shows one of the three states: `idle`, `running` or `needs_you`.
#[tauri::command]
pub async fn tray_set_state(state: String, tray: State<'_, Arc<Tray>>) -> Result<(), AppError> {
    tray.set_state(TrayState::parse(&state)?)
}

/// Shows or hides the icon (the user's setting).
#[tauri::command]
pub async fn tray_set_visible(
    visible: bool,
    app: AppHandle<Wry>,
    tray: State<'_, Arc<Tray>>,
) -> Result<(), AppError> {
    tray.set_visible(&app, visible)?;
    crate::reach::remember_tray(&app, visible);
    Ok(())
}
