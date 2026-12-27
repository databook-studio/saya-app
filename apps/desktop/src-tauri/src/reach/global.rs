//! The system-wide shortcut itself. The plugin is loaded the first time one is wanted, so
//! nothing registers with the system while the setting is off.

use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Mutex, MutexGuard, PoisonError};

use tauri::{AppHandle, Manager as _, Wry};
use tauri_plugin_global_shortcut::{GlobalShortcut, GlobalShortcutExt as _, ShortcutState};

use super::plan;
use super::shortcut::{self, Refusal, Registrar};
use super::store::{self, Saved};
use crate::error::AppError;

#[derive(Default)]
pub struct Reach {
    dir: Option<PathBuf>,
    /// Never held while waiting for the main thread, which takes it on a key press.
    saved: Mutex<Saved>,
    /// Whether the saved shortcut is registered now.
    working: AtomicBool,
}

impl Reach {
    pub fn open(dir: Option<PathBuf>) -> Self {
        let saved = dir.as_deref().map(store::load).unwrap_or_default();
        Self {
            dir,
            saved: Mutex::new(saved),
            working: AtomicBool::new(false),
        }
    }

    fn saved(&self) -> MutexGuard<'_, Saved> {
        self.saved.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn change(&self, edit: impl FnOnce(&mut Saved)) -> Result<(), AppError> {
        let mut saved = self.saved();
        edit(&mut saved);
        let dir = self.dir.as_deref();
        dir.ok_or(())
            .and_then(|dir| store::save(dir, &saved).map_err(drop))
            .map_err(|()| AppError::Storage("the setting was not saved".into()))
    }

    pub fn tray_shown(&self) -> bool {
        self.saved().tray_shown
    }

    pub fn remember_tray(&self, visible: bool) {
        if self.tray_shown() != visible {
            // Only a start at login reads it, and an ordinary window is the safe answer.
            let _ = self.change(|saved| saved.tray_shown = visible);
        }
    }

    pub fn keep_running(&self) -> bool {
        self.saved().keep_running
    }

    pub fn set_keep_running(&self, keep: bool) -> Result<(), AppError> {
        self.change(|saved| saved.keep_running = keep)
    }

    pub fn told_where(&self) -> bool {
        self.saved().told_where
    }

    pub fn remember_told(&self) {
        // Not written: it is only said again.
        let _ = self.change(|saved| saved.told_where = true);
    }

    pub fn shortcut(&self) -> (Option<String>, bool) {
        let shortcut = self.saved().shortcut.clone();
        (shortcut, self.working.load(Ordering::SeqCst))
    }
}

pub fn available() -> bool {
    if !cfg!(target_os = "linux") {
        return true;
    }
    let var = |name: &str| std::env::var(name).ok();
    plan::x11_session(
        var("XDG_SESSION_TYPE").as_deref(),
        var("WAYLAND_DISPLAY").as_deref(),
        var("DISPLAY").as_deref(),
    )
}

/// The plugin's registry. Used on the main thread only.
struct System<'a>(&'a AppHandle<Wry>);

impl Registrar for System<'_> {
    fn register(&self, shortcut: &str) -> Result<(), ()> {
        if self.0.try_state::<GlobalShortcut<Wry>>().is_none() {
            let plugin = tauri_plugin_global_shortcut::Builder::new().build();
            self.0.plugin(plugin).map_err(drop)?;
        }
        self.0
            .global_shortcut()
            .on_shortcut(shortcut, |app, _, event| {
                if event.state == ShortcutState::Pressed {
                    super::pressed(app);
                }
            })
            .map_err(drop)
    }

    fn unregister(&self, shortcut: &str) {
        let _ = self.0.global_shortcut().unregister(shortcut);
    }
}

/// Registers what was on when the app last closed. A refusal shows in the settings.
pub fn restore(app: &AppHandle<Wry>) {
    let reach = app.state::<Reach>();
    let wanted = reach.shortcut().0.filter(|_| available());
    if let Some(wanted) = wanted.and_then(|text| shortcut::parse(&text).ok()) {
        let taken = System(app).register(&wanted).is_ok();
        reach.working.store(taken, Ordering::SeqCst);
        if !taken {
            eprintln!("SAYA: the saved shortcut could not be registered");
        }
    }
}

/// Sets or turns off the shortcut. Call on the main thread.
pub fn set(app: &AppHandle<Wry>, new: Option<&str>) -> Result<(), AppError> {
    let denied = |text: &str| AppError::Denied(text.into());
    if !available() {
        return Err(denied("A system-wide shortcut is not available here."));
    }
    let reach = app.state::<Reach>();
    let (old, working) = reach.shortcut();
    let held = old.filter(|_| working);
    let now = shortcut::replace(&System(app), held.as_deref(), new).map_err(|refusal| {
        denied(match refusal {
            Refusal::Unknown => "That key cannot be used.",
            Refusal::NoModifier => "Hold at least one modifier key besides Shift.",
            Refusal::Taken => "The system would not give SAYA that shortcut.",
        })
    })?;
    reach.working.store(now.is_some(), Ordering::SeqCst);
    reach.change(|saved| saved.shortcut = now)
}
