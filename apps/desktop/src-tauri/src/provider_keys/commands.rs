//! The commands the webview may call to keep a provider key. Neither returns the key.

use tauri::{AppHandle, Runtime, State};
use tauri_plugin_opener::OpenerExt as _;

use crate::engine::consent::Gate;
use crate::engine::sidecar_program;
use crate::error::AppError;

use super::pages::key_page;
use super::{TIMEOUT, delete, store};

/// Stores a key in the OS key store through the bundled engine. The key is written to the
/// child's stdin and dropped; the app keeps no copy.
#[tauri::command]
pub async fn provider_key_store(
    name: String,
    key: String,
    gate: State<'_, Gate>,
) -> Result<(), AppError> {
    let program = sidecar_program()?;
    let stored = name.clone();
    tauri::async_runtime::spawn_blocking(move || store(&program, &[], &stored, key, TIMEOUT))
        .await
        .map_err(|_| AppError::Spawn("the key store task failed".into()))??;
    gate.typed(&name);
    Ok(())
}

/// Removes a stored key by name.
#[tauri::command]
pub async fn provider_key_delete(name: String, gate: State<'_, Gate>) -> Result<(), AppError> {
    gate.forgot(&name);
    let program = sidecar_program()?;
    tauri::async_runtime::spawn_blocking(move || delete(&program, &[], &name, TIMEOUT))
        .await
        .map_err(|_| AppError::Spawn("the key store task failed".into()))?
}

/// Opens the provider's own page for creating a key, in the default browser. The webview
/// names only the provider id; the address comes from a fixed table, and an id that is not in
/// it is refused.
#[tauri::command]
pub async fn provider_key_page<R: Runtime>(app: AppHandle<R>, id: String) -> Result<(), AppError> {
    let Some(url) = key_page(&id) else {
        return Err(AppError::Denied(
            "there is no key page for that provider".into(),
        ));
    };
    app.opener()
        .open_url(url, None::<&str>)
        .map_err(|_| AppError::Workspace("could not open the link".into()))
}
