//! The app's one window. Every look-up goes through here: `get_webview_window` finds nothing
//! while the preview's webview is in the window.

use tauri::plugin::{Builder, TauriPlugin};
use tauri::{AppHandle, Manager as _, Runtime, Url, Window};

/// The window's label, which is also the label of the app's own webview.
pub const LABEL: &str = "main";

pub fn get<R: Runtime>(app: &AppHandle<R>) -> Option<Window<R>> {
    app.get_window(LABEL)
}

/// Whether the app's own webview may go to `url`: the app as it is bundled (and, in a
/// development build, the development server). Nothing else is ever loaded in it.
fn own_address(url: &Url, dev: bool) -> bool {
    let bundled = if cfg!(windows) {
        url.scheme() == "http" && url.host_str() == Some("tauri.localhost")
    } else {
        url.scheme() == "tauri" && url.host_str() == Some("localhost")
    };
    let served = dev
        && url.scheme() == "http"
        && url.host_str() == Some("localhost")
        && url.port() == Some(1420);
    bundled || served || url.as_str() == "about:blank"
}

/// Keeps the app's webview on the app. The preview has a rule of its own.
pub fn navigation_guard<R: Runtime>() -> TauriPlugin<R> {
    Builder::new("own-address")
        .on_navigation(|webview, url| webview.label() != LABEL || own_address(url, tauri::is_dev()))
        .build()
}

// Not on Windows: see the mock runtime in Cargo.toml.
#[cfg(all(test, not(windows)))]
#[path = "main_window_tests.rs"]
mod tests;

#[cfg(test)]
mod address_tests {
    use super::own_address;
    use tauri::Url;

    fn own(url: &str, dev: bool) -> bool {
        own_address(&Url::parse(url).unwrap(), dev)
    }

    #[test]
    fn the_window_goes_to_the_apps_own_address_only() {
        let app = if cfg!(windows) {
            "http://tauri.localhost/index.html"
        } else {
            "tauri://localhost/index.html"
        };
        assert!(own(app, false));
        assert!(own("about:blank", false));
        assert!(own("http://localhost:1420/", true));
        for bad in [
            "http://localhost:1420/",
            "http://localhost:3000/",
            "https://example.com/",
            "file:///etc/passwd",
            "data:text/html,x",
            "http://ipc.localhost/",
            "tauri://example.com/",
            "http://tauri.localhost.example.com/",
        ] {
            assert!(!own(bad, false), "{bad}");
        }
        assert!(!own("http://localhost:3000/", true));
    }

    #[test]
    fn the_guard_is_installed() {
        assert!(include_str!("lib.rs").contains(".plugin(main_window::navigation_guard())"));
    }
}
