//! What closing the window does while "keep SAYA running" is on. Only the window's own close
//! is caught: logging out and shutting down end the app without asking it to close a window.

use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};

use tauri::{Manager as _, Runtime, Window};

use super::global::Reach;
use crate::dialog;
use crate::tray::Tray;

/// What closing the window does.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Close {
    /// As without the setting: the app quits.
    Quit,
    Hide,
    /// The first time: say where SAYA went, then hide.
    SayThenHide,
}

pub fn on_close(keep: bool, tray: bool, told: bool) -> Close {
    match (keep && tray, told) {
        (false, _) => Close::Quit,
        (true, true) => Close::Hide,
        (true, false) => Close::SayThenHide,
    }
}

/// One telling at a time: closing again while it is open does nothing.
static SAYING: AtomicBool = AtomicBool::new(false);

/// The window was asked to close. Answers whether it was kept, so that nothing else should ask
/// about it.
pub fn take<R: Runtime>(window: &Window<R>) -> bool {
    let app = window.app_handle();
    let reach = app.try_state::<Reach>();
    let way = on_close(
        reach.as_ref().is_some_and(|r| r.keep_running()),
        app.try_state::<Arc<Tray>>().is_some_and(|t| t.shown()),
        reach.as_ref().is_some_and(|r| r.told_where()),
    );
    match way {
        Close::Quit => false,
        Close::Hide => {
            hide(window);
            true
        }
        Close::SayThenHide => {
            if !SAYING.swap(true, Ordering::SeqCst) {
                let window = window.clone();
                // The dialog blocks while it is open: never on the main thread.
                std::thread::spawn(move || say_then_hide(&window));
            }
            true
        }
    }
}

fn say_then_hide<R: Runtime>(window: &Window<R>) {
    let app = window.app_handle();
    let place = if cfg!(target_os = "macos") {
        "in the menu bar, or from the Dock"
    } else {
        "in the notification area, or start SAYA again"
    };
    dialog::message(
        app,
        format!(
            "Chats, terminals and reminders go on. Open SAYA from its icon {place}. To end it, \
             use Quit in the icon's menu."
        ),
    )
    .title("SAYA is still running")
    .blocking_show();
    if let Some(reach) = app.try_state::<Reach>() {
        reach.remember_told();
    }
    hide(window);
    SAYING.store(false, Ordering::SeqCst);
}

fn hide<R: Runtime>(window: &Window<R>) {
    // The whole app, so that a full-screen window leaves no empty space behind it.
    #[cfg(target_os = "macos")]
    let _ = window.app_handle().hide();
    #[cfg(not(target_os = "macos"))]
    let _ = window.hide();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_hides_only_with_the_setting_on_and_an_icon_to_bring_it_back() {
        for told in [false, true] {
            assert_eq!(on_close(false, true, told), Close::Quit);
            assert_eq!(on_close(true, false, told), Close::Quit);
        }
        assert_eq!(on_close(true, true, false), Close::SayThenHide);
        assert_eq!(on_close(true, true, true), Close::Hide);
    }
}
