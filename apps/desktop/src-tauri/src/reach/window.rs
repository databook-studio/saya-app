//! What the shortcut and a start at login do to the window.

use std::sync::Arc;

use tauri::{App, AppHandle, Config, Manager as _, Window, Wry};

use super::global::{self, Reach};
use super::plan::{self, Press, Start};
use super::store;
use crate::main_window;
use crate::notify::commands::show_window;
use crate::tray::Tray;

/// Decided before the window is made, so that a quiet start never flashes or takes the keyboard.
pub fn prepare(config: &mut Config) -> Start {
    let tray_shown = dirs::data_dir()
        .map(|dir| store::load(&dir.join(&config.identifier)))
        .is_some_and(|saved| saved.tray_shown);
    let args: Vec<String> = std::env::args_os()
        .map(|a| a.to_string_lossy().into_owned())
        .collect();
    let start = plan::start(&args, tray_shown);
    for window in &mut config.app.windows {
        window.focus = window.focus && start == Start::Normal;
        window.visible = window.visible && start != Start::Hidden;
    }
    start
}

/// Takes the saved shortcut and, on a hidden start, puts the icon there to open SAYA from.
pub fn at_setup(app: &App<Wry>, start: Start) {
    let handle = app.handle();
    let dir = app.path().app_data_dir().ok();
    handle.manage(Reach::open(dir));
    global::restore(handle);
    if start == Start::Hidden {
        let tray = handle.state::<Arc<Tray>>();
        // Without the icon a hidden window could not be found again.
        if tray.set_visible(handle, true).is_err() {
            show_window(handle);
        }
    }
}

/// The page shows or hides the tray icon: the next start at login needs to know.
pub fn remember_tray(app: &AppHandle<Wry>, visible: bool) {
    if let Some(reach) = app.try_state::<Reach>() {
        reach.remember_tray(visible);
    }
}

#[cfg(not(windows))]
fn in_front(window: &Window<Wry>) -> bool {
    window.is_focused().unwrap_or(false)
}

/// Asked of Windows itself: `is_focused` is false while the web view inside holds the keyboard,
/// which is whenever the user is typing in SAYA.
#[cfg(windows)]
fn in_front(window: &Window<Wry>) -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow;

    // SAFETY: takes no argument and returns a handle or null, which is only compared.
    let front = unsafe { GetForegroundWindow() };
    window.hwnd().is_ok_and(|ours| std::ptr::eq(ours.0, front))
}

/// The shortcut was pressed. It only moves the window: nothing is sent or changed.
pub fn pressed(app: &AppHandle<Wry>) {
    let Some(window) = main_window::get(app) else {
        return;
    };
    let tray = app.try_state::<Reach>().is_some_and(|r| r.tray_shown());
    let press = plan::on_press(
        window.is_visible().unwrap_or(false),
        window.is_minimized().unwrap_or(false),
        in_front(&window),
        tray,
        cfg!(target_os = "macos"),
    );
    match press {
        Press::Show => show_window(app),
        Press::Minimise => {
            let _ = window.minimize();
        }
        #[cfg(target_os = "macos")]
        Press::Hide => {
            let _ = app.hide();
        }
        #[cfg(not(target_os = "macos"))]
        Press::Hide => {
            let _ = window.hide();
        }
    }
}
