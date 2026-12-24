//! The macOS menu bar: the standard one, with its own Quit. The standard item ends the process
//! straight away, so a terminal that is running a program could not be asked about. Quit from
//! the Dock, and logging out, still end it that way.

use tauri::menu::{Menu, MenuItem, MenuItemKind};
use tauri::{AppHandle, Runtime};

pub const QUIT: &str = "app-quit";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let menu = Menu::default(app)?;
    // The first submenu is the app's own, and its Quit is the last thing in it.
    let items = menu.items()?;
    if let Some(MenuItemKind::Submenu(own)) = items.first()
        && let Some(MenuItemKind::Predefined(last)) = own.items()?.last()
        && last.text()?.starts_with("Quit")
    {
        own.remove(last)?;
        let quit = MenuItem::with_id(app, QUIT, "Quit SAYA", true, Some("Cmd+Q"))?;
        own.append(&quit)?;
    }
    Ok(menu)
}
