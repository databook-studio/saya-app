//! Quitting and restarting end every terminal. When one is running a program the user is asked
//! first, by the same question for every way out; a shell waiting at its prompt asks nothing.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{AppHandle, Manager as _, Runtime, Window, WindowEvent};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind};

use crate::workspace::WorkspaceState;
use crate::{dialog, main_window};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Leaving {
    Quit,
    Update,
}

#[derive(Debug, PartialEq, Eq)]
pub struct Question {
    pub title: &'static str,
    pub text: String,
    /// The button that goes on; the other one, and closing the dialog, stay.
    pub proceed: &'static str,
}

fn question(running: usize, leaving: Leaving) -> Question {
    let (title, proceed, doing) = match leaving {
        Leaving::Quit => ("Quit SAYA?", "Quit", "Quitting"),
        Leaving::Update => (
            "Update and restart SAYA?",
            "Update and restart",
            "Restarting",
        ),
    };
    let text = if running == 1 {
        format!(
            "1 terminal is still running a program. {doing} ends it, and work it has not \
             saved can be lost."
        )
    } else {
        format!(
            "{running} terminals are still running a program. {doing} ends them, and work \
             they have not saved can be lost."
        )
    };
    Question {
        title,
        text,
        proceed,
    }
}

/// Whether to go on: at once when nothing runs, else what `ask` answers.
fn may_leave(running: usize, leaving: Leaving, ask: impl FnOnce(Question) -> bool) -> bool {
    running == 0 || ask(question(running, leaving))
}

fn running<R: Runtime>(app: &AppHandle<R>) -> usize {
    app.state::<Arc<WorkspaceState>>()
        .terminals
        .running_programs()
}

/// Asks in a native dialog if need be. Blocks while it is open: never call on the main thread.
pub fn confirm<R: Runtime>(app: &AppHandle<R>, leaving: Leaving) -> bool {
    may_leave(running(app), leaving, |question| {
        dialog::message(app, question.text)
            .title(question.title)
            .kind(MessageDialogKind::Warning)
            .buttons(MessageDialogButtons::OkCancelCustom(
                question.proceed.into(),
                "Cancel".into(),
            ))
            .blocking_show()
    })
}

/// The one question at a time: a second Quit while it is open does nothing.
static ASKING: AtomicBool = AtomicBool::new(false);

/// Ends the app, after asking when a terminal is running a program.
pub fn quit<R: Runtime>(app: &AppHandle<R>) {
    if running(app) == 0 {
        app.exit(0);
        return;
    }
    if ASKING.swap(true, Ordering::SeqCst) {
        return;
    }
    // A question nobody can see would leave Quit doing nothing.
    crate::notify::commands::show_window(app);
    let app = app.clone();
    std::thread::spawn(move || {
        if confirm(&app, Leaving::Quit) {
            app.exit(0);
        }
        ASKING.store(false, Ordering::SeqCst);
    });
}

/// Closing the app's window ends the app, so it is held back the same way, unless SAYA is set to
/// keep running: then the window only hides.
pub fn on_window_event<R: Runtime>(window: &Window<R>, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event
        && window.label() == main_window::LABEL
    {
        if crate::reach::closing::take(window) {
            api.prevent_close();
        } else if running(window.app_handle()) > 0 {
            api.prevent_close();
            quit(window.app_handle());
        }
    }
}

#[cfg(test)]
#[path = "leaving_tests.rs"]
mod tests;
