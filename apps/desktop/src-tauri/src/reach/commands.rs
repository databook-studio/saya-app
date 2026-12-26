//! The four commands the settings page calls. The page gets no plugin command.

use std::sync::mpsc;

use serde::Serialize;
use tauri::{AppHandle, State, Wry};

use super::global::{self, Reach};
use super::login::{self, State as Login};
use super::shortcut::SUGGESTED;
use crate::error::AppError;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    shortcut_available: bool,
    shortcut: Option<String>,
    /// False when one is saved and the system would not give it.
    shortcut_working: bool,
    suggested: &'static str,
    /// `off`, `on` or `blocked` (switched off in the system's settings); absent where an entry
    /// would not work.
    login: Option<&'static str>,
    keep_running: bool,
}

fn status(reach: &Reach) -> Status {
    let (shortcut, shortcut_working) = reach.shortcut();
    Status {
        shortcut_available: global::available(),
        shortcut,
        shortcut_working,
        suggested: SUGGESTED,
        login: login::read().map(|state| match state {
            Login::Off => "off",
            Login::On => "on",
            Login::TurnedOffBySystem => "blocked",
        }),
        keep_running: reach.keep_running(),
    }
}

#[tauri::command]
pub async fn reach_status(reach: State<'_, Reach>) -> Result<Status, AppError> {
    Ok(status(&reach))
}

#[tauri::command]
pub async fn reach_set_shortcut(
    app: AppHandle<Wry>,
    reach: State<'_, Reach>,
    shortcut: Option<String>,
) -> Result<Status, AppError> {
    let failed = || AppError::Denied("the shortcut was not changed".into());
    let (done, answer) = mpsc::channel();
    let handle = app.clone();
    app.run_on_main_thread(move || {
        let _ = done.send(global::set(&handle, shortcut.as_deref()));
    })
    .map_err(|_| failed())?;
    answer.recv().map_err(|_| failed())??;
    Ok(status(&reach))
}

#[tauri::command]
pub async fn reach_set_login(reach: State<'_, Reach>, enabled: bool) -> Result<Status, AppError> {
    login::write(enabled)?;
    Ok(status(&reach))
}

#[tauri::command]
pub async fn reach_set_keep_running(
    reach: State<'_, Reach>,
    enabled: bool,
) -> Result<Status, AppError> {
    reach.set_keep_running(enabled)?;
    Ok(status(&reach))
}
