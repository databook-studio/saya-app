//! `open_saya_file`: the one command over the rules in this module.

use std::path::Path;

use serde::Serialize;

use super::{Folders, Found, check};
use crate::error::AppError;

#[derive(Debug, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum SayaFile {
    /// It is there and would open.
    Ready,
    Opened,
    Missing,
}

/// Opens one of the engine's three user files with the system's default app; with `check_only`
/// it only says whether it could.
#[tauri::command]
pub async fn open_saya_file(path: String, check_only: bool) -> Result<SayaFile, AppError> {
    let folders = Folders::from_env(|name| std::env::var_os(name));
    let real = match check(&folders, Path::new(&path)) {
        Ok(Found::Present(real)) => real,
        Ok(Found::Missing) => return Ok(SayaFile::Missing),
        Err(reason) => return Err(AppError::Denied(reason.into())),
    };
    if check_only {
        return Ok(SayaFile::Ready);
    }
    tauri_plugin_opener::open_path(real, None::<&str>)
        .map_err(|_| AppError::Workspace("could not open it".into()))?;
    Ok(SayaFile::Opened)
}
