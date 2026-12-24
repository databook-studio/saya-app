//! Every native dialog is built here, so each one is owned by the app's window. An unowned one
//! can end up behind the window, which then looks dead. On macOS an owned dialog is a sheet.

use tauri::{AppHandle, Runtime};
use tauri_plugin_dialog::{DialogExt as _, FileDialogBuilder, MessageDialogBuilder};

use crate::main_window;

/// A file or folder picker owned by the app's window.
pub fn file<R: Runtime>(app: &AppHandle<R>) -> FileDialogBuilder<R> {
    let picker = app.dialog().file();
    match main_window::get(app) {
        Some(window) => picker.set_parent(&window),
        None => picker,
    }
}

/// A message or question owned by the app's window.
pub fn message<R: Runtime>(app: &AppHandle<R>, text: impl Into<String>) -> MessageDialogBuilder<R> {
    let message = app.dialog().message(text);
    match main_window::get(app) {
        Some(window) => message.parent(&window),
        None => message,
    }
}

#[cfg(test)]
#[path = "dialog_tests.rs"]
mod tests;
