//! The one command the webview calls to show a notification.

use tauri::{AppHandle, Runtime};

use super::note::Note;
#[cfg(target_os = "macos")]
use super::slots::{MAX_WAITING, Slots};
use crate::error::AppError;

/// Emitted when the user clicks a notification; the payload is the chat id it carried.
#[cfg(target_os = "macos")]
pub const EVENT_OPEN: &str = "notification://open";

/// The same for a reminder; the payload is its id.
#[cfg(target_os = "macos")]
pub const EVENT_REMINDER: &str = "reminder://open";

#[cfg(target_os = "macos")]
static SLOTS: Slots = Slots::new(MAX_WAITING);

/// Brings the main window forward after a click.
pub(crate) fn show_window<R: Runtime>(app: &AppHandle<R>) {
    // Hidden as a whole app (by the shortcut, or a start at login), macOS needs the app back.
    #[cfg(target_os = "macos")]
    let _ = app.show();
    if let Some(window) = crate::main_window::get(app) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

/// Shows a notification and, where the platform reports clicks, waits for one on a worker
/// thread. A click brings the window forward and emits the chat id.
#[cfg(target_os = "macos")]
pub(crate) fn deliver<R: Runtime>(app: &AppHandle<R>, note: Note) {
    use mac_notification_sys::{Notification, NotificationResponse, set_application};
    use tauri::Emitter as _;

    let bundle = if tauri::is_dev() {
        "com.apple.Terminal".to_string()
    } else {
        app.config().identifier.clone()
    };
    // The bundle can be set once per process; a repeat is not an error worth acting on.
    let _ = set_application(&bundle);
    let slot = SLOTS.take();
    let mut shown = Notification::new();
    shown.title(&note.title).message(&note.body);
    if note.reminder {
        shown.default_sound();
    }
    if slot.is_some() {
        shown.wait_for_click(true);
    }
    let clicked = matches!(shown.send(), Ok(NotificationResponse::Click));
    drop(slot);
    if clicked {
        show_window(app);
        let event = if note.reminder {
            EVENT_REMINDER
        } else {
            EVENT_OPEN
        };
        let _ = app.emit(event, note.session_id);
    }
}

/// Other platforms: the notification plugin shows it; it reports no clicks.
#[cfg(not(target_os = "macos"))]
pub(crate) fn deliver<R: Runtime>(app: &AppHandle<R>, note: Note) {
    use tauri_plugin_notification::NotificationExt as _;

    let mut shown = app
        .notification()
        .builder()
        .title(note.title)
        .body(note.body);
    if note.reminder {
        // The system's own sound for a notification, by each system's name for it.
        shown = shown.sound(if cfg!(windows) {
            "Default"
        } else {
            "message-new-instant"
        });
    }
    let _ = shown.show();
}

/// Shows a notification for a chat. The text is bounded and the chat id comes back with a click.
#[tauri::command]
pub async fn notify_chat<R: Runtime>(
    app: AppHandle<R>,
    title: String,
    body: String,
    session_id: String,
) -> Result<(), AppError> {
    let note = Note::clean(&title, &body, &session_id)?;
    // Waiting for a click can take as long as the notification stays up: never on an async thread.
    drop(tauri::async_runtime::spawn_blocking(move || {
        deliver(&app, note);
    }));
    Ok(())
}
