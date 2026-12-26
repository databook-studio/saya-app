//! The launch agent in the user's `Library/LaunchAgents`.

use super::State;
use crate::reach::plan::AT_LOGIN;

pub const LABEL: &str = "com.databookstudio.saya.login";

fn program(exe: &str) -> String {
    let escaped = exe
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;");
    format!("<string>{escaped}</string>")
}

pub fn plist(exe: &str) -> Option<String> {
    (!exe.chars().any(char::is_control)).then(|| {
        format!(
            r#"<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>{LABEL}</string>
    <key>ProgramArguments</key>
    <array>
        {program}
        <string>{AT_LOGIN}</string>
    </array>
    <key>RunAtLoad</key>
    <true/>
    <key>ProcessType</key>
    <string>Interactive</string>
</dict>
</plist>
"#,
            program = program(exe)
        )
    })
}

/// A copy run from a disk image or from the system's quarantine folder is gone by the next
/// login, so an entry for it would do nothing.
pub fn temporary_place(exe: &str) -> bool {
    exe.starts_with("/Volumes/") || exe.contains("/AppTranslocation/")
}

/// `blocked` is what macOS says about the agent: the user switched it off in Login Items.
pub fn state(content: Option<&str>, exe: &str, blocked: bool) -> State {
    match content {
        Some(text) if text.contains(&program(exe)) && blocked => State::TurnedOffBySystem,
        Some(text) if text.contains(&program(exe)) => State::On,
        _ => State::Off,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = "/Users/a & <b>/SAYA.app/Contents/MacOS/saya-desktop";

    #[test]
    fn escapes_the_program_and_starts_it_once_at_login() {
        let text = plist(EXE).unwrap();
        assert!(text.contains(
            "<string>/Users/a &amp; &lt;b&gt;/SAYA.app/Contents/MacOS/saya-desktop</string>"
        ));
        assert!(text.contains("<string>--at-login</string>"));
        assert!(text.contains("<key>RunAtLoad</key>\n    <true/>"));
        assert!(
            !text.contains("KeepAlive"),
            "it must not restart what the user quit"
        );
    }

    #[test]
    fn knows_a_copy_that_will_not_be_there_at_the_next_login() {
        assert!(temporary_place(
            "/Volumes/SAYA/SAYA.app/Contents/MacOS/saya-desktop"
        ));
        assert!(temporary_place(
            "/private/var/folders/x/AppTranslocation/1/d/SAYA.app"
        ));
        assert!(!temporary_place(
            "/Applications/SAYA.app/Contents/MacOS/saya-desktop"
        ));
    }

    #[test]
    fn refuses_a_path_with_control_characters() {
        assert_eq!(plist("/a\u{1}b"), None);
    }

    #[test]
    fn is_on_only_for_this_program_and_allowed_by_the_system() {
        let text = plist(EXE).unwrap();
        assert_eq!(state(Some(&text), EXE, false), State::On);
        assert_eq!(state(Some(&text), EXE, true), State::TurnedOffBySystem);
        assert_eq!(state(Some(&text), "/elsewhere", false), State::Off);
        assert_eq!(state(None, EXE, true), State::Off);
    }
}
