//! Building and steering the preview webview. Every address that reaches it is validated here.

use serde::Serialize;
use tauri::webview::{NewWindowResponse, PageLoadEvent, WebviewBuilder};
use tauri::{
    AppHandle, Emitter as _, EventTarget, LogicalPosition, LogicalSize, Manager, Position, Rect,
    Runtime, Size, Url, WebviewUrl,
};

use super::PREVIEW_LABEL;
use super::rect::Rect as Area;
use super::url::{allowed, validate};
use crate::error::AppError;

pub const EVENT_NAVIGATED: &str = "preview://navigated";
pub const EVENT_BLOCKED: &str = "preview://blocked";

#[derive(Clone, Serialize)]
struct Navigated {
    url: String,
}

#[derive(Clone, Serialize)]
struct Blocked {
    /// The host only: enough to say what was refused, never a query string.
    host: String,
}

fn failed(_: tauri::Error) -> AppError {
    AppError::Denied("The preview could not do that.".into())
}

fn tell_main<R: Runtime, S: Serialize + Clone>(app: &AppHandle<R>, event: &str, payload: S) {
    let _ = app.emit_to(EventTarget::webview("main"), event, payload);
}

fn bounds(area: Area) -> Rect {
    Rect {
        position: Position::Logical(LogicalPosition::new(area.x, area.y)),
        size: Size::Logical(LogicalSize::new(area.width, area.height)),
    }
}

fn builder<R: Runtime>(app: &AppHandle<R>, url: Url) -> WebviewBuilder<R> {
    let for_navigation = app.clone();
    let for_load = app.clone();
    let builder = WebviewBuilder::new(PREVIEW_LABEL, WebviewUrl::External(url))
        // No state is shared with the app's own webview: on macOS the non-persistent store,
        // elsewhere a folder of its own.
        .incognito(true)
        // Redirects and links inside the page come through here too.
        .on_navigation(move |next| {
            let ok = allowed(next);
            if !ok {
                let host = next.host_str().unwrap_or_default().to_owned();
                tell_main(&for_navigation, EVENT_BLOCKED, Blocked { host });
            }
            ok
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_download(|_, _| false)
        .on_page_load(move |_, payload| {
            if payload.event() == PageLoadEvent::Finished {
                let url = payload.url().as_str().to_owned();
                tell_main(&for_load, EVENT_NAVIGATED, Navigated { url });
            }
        });
    #[cfg(not(target_os = "macos"))]
    let builder = match app.path().app_data_dir() {
        Ok(dir) => builder.data_directory(dir.join("preview-webview")),
        Err(_) => builder,
    };
    builder
}

/// Shows the preview over `area`. The first call needs an address and creates the view; later
/// calls navigate when given one, and always move and show it.
pub fn show<R: Runtime>(app: &AppHandle<R>, url: Option<&str>, area: Area) -> Result<(), AppError> {
    let target = url.map(validate).transpose()?;
    if let Some(webview) = app.get_webview(PREVIEW_LABEL) {
        if let Some(target) = target {
            webview.navigate(target).map_err(failed)?;
        }
        webview.set_bounds(bounds(area)).map_err(failed)?;
        return webview.show().map_err(failed);
    }
    let target = target.ok_or_else(|| AppError::Denied("Enter an address first.".into()))?;
    let window = crate::main_window::get(app)
        .ok_or_else(|| AppError::Denied("The window is not available.".into()))?;
    let rect = bounds(area);
    window
        .add_child(builder(app, target), rect.position, rect.size)
        .map(|_| ())
        .map_err(failed)
}

pub fn set_bounds<R: Runtime>(app: &AppHandle<R>, area: Area) -> Result<(), AppError> {
    match app.get_webview(PREVIEW_LABEL) {
        Some(webview) => webview.set_bounds(bounds(area)).map_err(failed),
        None => Ok(()),
    }
}

pub fn hide<R: Runtime>(app: &AppHandle<R>) -> Result<(), AppError> {
    match app.get_webview(PREVIEW_LABEL) {
        Some(webview) => webview.hide().map_err(failed),
        None => Ok(()),
    }
}

pub fn close<R: Runtime>(app: &AppHandle<R>) -> Result<(), AppError> {
    match app.get_webview(PREVIEW_LABEL) {
        Some(webview) => webview.close().map_err(failed),
        None => Ok(()),
    }
}

/// The three moves of the toolbar. Nothing else can be asked of the page.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Step {
    Back,
    Forward,
    Reload,
}

pub fn step<R: Runtime>(app: &AppHandle<R>, step: Step) -> Result<(), AppError> {
    let Some(webview) = app.get_webview(PREVIEW_LABEL) else {
        return Ok(());
    };
    match step {
        Step::Back => webview.eval("history.back()"),
        Step::Forward => webview.eval("history.forward()"),
        Step::Reload => webview.reload(),
    }
    .map_err(failed)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_three_steps_can_be_asked_for() {
        for ok in ["back", "forward", "reload"] {
            assert!(serde_json::from_str::<Step>(&format!("\"{ok}\"")).is_ok());
        }
        for bad in ["eval", "navigate", "Back", "history.back()", ""] {
            assert!(
                serde_json::from_str::<Step>(&format!("\"{bad}\"")).is_err(),
                "{bad}"
            );
        }
    }

    #[test]
    fn the_preview_label_is_not_the_label_the_capability_grants() {
        assert_ne!(PREVIEW_LABEL, "main");
    }
}
