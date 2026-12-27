//! The two decisions about the window: what the shortcut does to it, and how it starts.

/// The argument the login entry starts the app with.
pub const AT_LOGIN: &str = "--at-login";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Press {
    Show,
    /// To the tray: its icon brings the window back.
    Hide,
    /// Without an icon a hidden window would have nothing to bring it back with.
    Minimise,
}

/// What the shortcut does: SAYA in front goes away, anything else comes forward. On macOS the
/// app itself is hidden either way, as the Dock icon brings it back.
pub fn on_press(visible: bool, minimised: bool, focused: bool, tray: bool, mac: bool) -> Press {
    match (visible && !minimised && focused, tray || mac) {
        (false, _) => Press::Show,
        (true, true) => Press::Hide,
        (true, false) => Press::Minimise,
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Start {
    Normal,
    /// At login with the tray icon shown: no window.
    Hidden,
    /// At login without it: an ordinary window that does not take the keyboard.
    Unfocused,
}

pub fn start<S: AsRef<str>>(args: &[S], tray_shown: bool) -> Start {
    match (args.iter().any(|a| a.as_ref() == AT_LOGIN), tray_shown) {
        (false, _) => Start::Normal,
        (true, true) => Start::Hidden,
        (true, false) => Start::Unfocused,
    }
}

/// Whether a Linux session can have a system-wide shortcut: X11 only. Under Wayland an X grab
/// hears keys only while an X window has them, so it is not offered.
pub fn x11_session(kind: Option<&str>, wayland: Option<&str>, display: Option<&str>) -> bool {
    let set = |value: Option<&str>| value.is_some_and(|v| !v.is_empty());
    set(display) && !set(wayland) && kind != Some("wayland")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn saya_in_front_goes_away() {
        assert_eq!(on_press(true, false, true, true, false), Press::Hide);
        assert_eq!(on_press(true, false, true, false, false), Press::Minimise);
        assert_eq!(on_press(true, false, true, false, true), Press::Hide);
    }

    #[test]
    fn anything_else_comes_forward() {
        for (visible, minimised, focused) in [
            (false, false, false),
            (false, false, true),
            (true, true, true),
            (true, true, false),
            (true, false, false),
        ] {
            for (tray, mac) in [(true, false), (false, false), (false, true)] {
                let press = on_press(visible, minimised, focused, tray, mac);
                assert_eq!(press, Press::Show, "{visible} {minimised} {focused}");
            }
        }
    }

    #[test]
    fn a_shortcut_is_offered_on_x11_only() {
        assert!(x11_session(Some("x11"), None, Some(":0")));
        assert!(x11_session(None, Some(""), Some(":0")));
        assert!(!x11_session(Some("wayland"), None, Some(":0")));
        assert!(!x11_session(None, Some("wayland-0"), Some(":0")));
        assert!(!x11_session(Some("tty"), None, None));
    }

    #[test]
    fn only_a_login_start_is_quiet() {
        assert_eq!(start(&["saya"], true), Start::Normal);
        assert_eq!(start(&["saya", "--at-logins"], true), Start::Normal);
        assert_eq!(start(&["saya", AT_LOGIN], true), Start::Hidden);
        assert_eq!(start(&["saya", AT_LOGIN], false), Start::Unfocused);
    }
}
