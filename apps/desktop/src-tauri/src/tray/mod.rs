//! The menu-bar (tray) icon: three states, a small menu, and a setting to hide it. The webview
//! reports the state and the setting; the menu items that need the chat view (new chat, stop all)
//! are sent back to it as an event, so the question "stop everything?" is asked in the app and
//! never answered here. Quit and Open need nothing from the page and are handled here.

pub mod commands;
mod glyph;

use std::sync::Mutex;

use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{TrayIcon, TrayIconBuilder};
use tauri::{AppHandle, Emitter as _, Wry};

use crate::error::AppError;

/// Emitted to the webview for a menu item that needs the chat view.
pub const EVENT_ACTION: &str = "tray://action";
const TRAY_ID: &str = "saya-tray";

/// What the icon shows: nothing going on, a chat running, or something waiting on the person.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
pub enum TrayState {
    #[default]
    Idle,
    Running,
    NeedsYou,
}

impl TrayState {
    pub fn parse(name: &str) -> Result<Self, AppError> {
        match name {
            "idle" => Ok(Self::Idle),
            "running" => Ok(Self::Running),
            "needs_you" => Ok(Self::NeedsYou),
            _ => Err(AppError::Denied("unknown menu-bar state".into())),
        }
    }

    pub fn tooltip(self) -> &'static str {
        match self {
            Self::Idle => "SAYA",
            Self::Running => "SAYA: working",
            Self::NeedsYou => "SAYA: needs you",
        }
    }

    /// Stopping is offered only when something is running or waiting.
    pub fn can_stop(self) -> bool {
        self != Self::Idle
    }
}

/// A menu item, by the id it was built with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum MenuAction {
    Open,
    NewChat,
    StopAll,
    Quit,
}

impl MenuAction {
    pub fn from_id(id: &str) -> Option<Self> {
        match id {
            "open" => Some(Self::Open),
            "new-chat" => Some(Self::NewChat),
            "stop-all" => Some(Self::StopAll),
            "quit" => Some(Self::Quit),
            _ => None,
        }
    }

    /// The event payload for an item the page answers; `None` for one handled here.
    pub fn page_payload(self) -> Option<&'static str> {
        match self {
            Self::NewChat => Some("new-chat"),
            Self::StopAll => Some("stop-all"),
            Self::Open | Self::Quit => None,
        }
    }
}

fn image(state: TrayState) -> Image<'static> {
    Image::new_owned(glyph::render(state), glyph::SIZE, glyph::SIZE)
}

#[derive(Default)]
struct Inner {
    state: TrayState,
    icon: Option<TrayIcon<Wry>>,
    stop: Option<MenuItem<Wry>>,
    shown: bool,
}

/// The icon and what it last showed. Created on the first request to show it.
#[derive(Default)]
pub struct Tray {
    inner: Mutex<Inner>,
}

fn on_menu(app: &AppHandle<Wry>, id: &str) {
    let Some(action) = MenuAction::from_id(id) else {
        return;
    };
    if action == MenuAction::Quit {
        crate::leaving::quit(app);
        return;
    }
    crate::notify::commands::show_window(app);
    if let Some(payload) = action.page_payload() {
        let _ = app.emit(EVENT_ACTION, payload);
    }
}

fn build(app: &AppHandle<Wry>, state: TrayState) -> tauri::Result<(TrayIcon<Wry>, MenuItem<Wry>)> {
    let open = MenuItem::with_id(app, "open", "Open SAYA", true, None::<&str>)?;
    let new_chat = MenuItem::with_id(app, "new-chat", "New chat", true, None::<&str>)?;
    let stop = MenuItem::with_id(
        app,
        "stop-all",
        "Stop all running chats",
        state.can_stop(),
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "Quit SAYA", true, None::<&str>)?;
    let rule = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&open, &new_chat, &stop, &rule, &quit])?;
    let icon = TrayIconBuilder::with_id(TRAY_ID)
        .icon(image(state))
        .icon_as_template(true)
        .tooltip(state.tooltip())
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app, event| on_menu(app, event.id().as_ref()))
        .build(app)?;
    Ok((icon, stop))
}

impl Tray {
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Inner>, AppError> {
        self.inner
            .lock()
            .map_err(|_| AppError::Workspace("menu-bar state unavailable".into()))
    }

    /// Remembers the state and, if the icon exists, shows it.
    pub fn set_state(&self, state: TrayState) -> Result<(), AppError> {
        let mut inner = self.lock()?;
        inner.state = state;
        if let Some(icon) = &inner.icon {
            let _ = icon.set_icon(Some(image(state)));
            let _ = icon.set_tooltip(Some(state.tooltip()));
        }
        if let Some(stop) = &inner.stop {
            let _ = stop.set_enabled(state.can_stop());
        }
        Ok(())
    }

    /// Whether the icon is there to be clicked now.
    pub fn shown(&self) -> bool {
        self.lock().is_ok_and(|inner| inner.shown)
    }

    /// Shows the icon (making it on first use) or hides it. Hiding before it exists does nothing.
    pub fn set_visible(&self, app: &AppHandle<Wry>, visible: bool) -> Result<(), AppError> {
        let mut inner = self.lock()?;
        match (&inner.icon, visible) {
            (Some(icon), _) => {
                let _ = icon.set_visible(visible);
            }
            (None, true) => {
                let (icon, stop) = build(app, inner.state)
                    .map_err(|_| AppError::Workspace("could not show the menu-bar icon".into()))?;
                inner.icon = Some(icon);
                inner.stop = Some(stop);
            }
            (None, false) => {}
        }
        inner.shown = visible;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_the_three_states_and_nothing_else() {
        assert_eq!(TrayState::parse("idle"), Ok(TrayState::Idle));
        assert_eq!(TrayState::parse("running"), Ok(TrayState::Running));
        assert_eq!(TrayState::parse("needs_you"), Ok(TrayState::NeedsYou));
        for bad in ["", "Idle", "needs-you", "idle ", "running\n"] {
            assert!(TrayState::parse(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn stopping_is_offered_only_when_something_runs_or_waits() {
        assert!(!TrayState::Idle.can_stop());
        assert!(TrayState::Running.can_stop());
        assert!(TrayState::NeedsYou.can_stop());
    }

    #[test]
    fn the_tooltips_name_the_state_without_any_chat_text() {
        let tips =
            [TrayState::Idle, TrayState::Running, TrayState::NeedsYou].map(TrayState::tooltip);
        assert_eq!(tips, ["SAYA", "SAYA: working", "SAYA: needs you"]);
    }

    #[test]
    fn maps_each_menu_id_to_one_action_and_ignores_others() {
        assert_eq!(MenuAction::from_id("open"), Some(MenuAction::Open));
        assert_eq!(MenuAction::from_id("new-chat"), Some(MenuAction::NewChat));
        assert_eq!(MenuAction::from_id("stop-all"), Some(MenuAction::StopAll));
        assert_eq!(MenuAction::from_id("quit"), Some(MenuAction::Quit));
        assert_eq!(MenuAction::from_id("rm -rf"), None);
    }

    #[test]
    fn only_the_two_items_that_need_the_chat_view_go_to_the_page() {
        assert_eq!(MenuAction::NewChat.page_payload(), Some("new-chat"));
        assert_eq!(MenuAction::StopAll.page_payload(), Some("stop-all"));
        assert_eq!(MenuAction::Open.page_payload(), None);
        assert_eq!(MenuAction::Quit.page_payload(), None);
    }
}
