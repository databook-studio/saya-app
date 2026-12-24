//! What the main webview may ask of the preview. Each command re-validates what it is given;
//! the address check lives in `url.rs`, and no command takes a script, a path or a header.

use tauri::{AppHandle, Runtime, State};

use super::PreviewState;
use super::rect::Rect;
use super::view::{self, Step};
use crate::error::AppError;
use std::sync::Arc;

fn locked<T>(
    state: &PreviewState,
    run: impl FnOnce() -> Result<T, AppError>,
) -> Result<T, AppError> {
    let _guard = state
        .gate
        .lock()
        .map_err(|_| AppError::Denied("The preview is busy.".into()))?;
    run()
}

/// Shows the preview over the given area, creating it on first use. `url` is required then and
/// optional later (omit it to just move or show the view).
#[tauri::command]
pub async fn preview_show<R: Runtime>(
    app: AppHandle<R>,
    state: State<'_, Arc<PreviewState>>,
    url: Option<String>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), AppError> {
    let area = Rect::new(x, y, width, height)?;
    locked(&state, || view::show(&app, url.as_deref(), area))
}

/// Moves and resizes the preview with the pane.
#[tauri::command]
pub async fn preview_bounds<R: Runtime>(
    app: AppHandle<R>,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), AppError> {
    view::set_bounds(&app, Rect::new(x, y, width, height)?)
}

/// Hides the preview (the pane is not showing, or a dialog is in front of it).
#[tauri::command]
pub async fn preview_hide<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    view::hide(&app)
}

/// Destroys the preview and the page in it.
#[tauri::command]
pub async fn preview_close<R: Runtime>(app: AppHandle<R>) -> Result<(), AppError> {
    view::close(&app)
}

/// Back, forward or reload.
#[tauri::command]
pub async fn preview_step<R: Runtime>(app: AppHandle<R>, action: Step) -> Result<(), AppError> {
    view::step(&app, action)
}
