//! The one command the webview calls for the power assertion.

use std::sync::Arc;

use tauri::State;

use super::KeepAwake;
use crate::error::AppError;

/// Holds (`true`) or releases (`false`) the keep-awake assertion. Idempotent.
#[tauri::command]
pub async fn keep_awake(active: bool, awake: State<'_, Arc<KeepAwake>>) -> Result<(), AppError> {
    awake.set(active)
}
