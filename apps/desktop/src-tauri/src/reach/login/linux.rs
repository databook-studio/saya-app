//! The desktop entry in the user's autostart folder.

use super::State;
use crate::reach::plan::AT_LOGIN;

/// The program as one quoted `Exec` argument: escaped for the quoting, then once more for the
/// file's own string escapes, with `%` doubled so that it is no field code.
fn exec(exe: &str) -> String {
    let mut quoted = String::new();
    for c in exe.chars() {
        match c {
            '"' | '`' | '$' => {
                quoted.push_str("\\\\");
                quoted.push(c);
            }
            '\\' => quoted.push_str("\\\\\\\\"),
            '%' => quoted.push_str("%%"),
            _ => quoted.push(c),
        }
    }
    format!("Exec=\"{quoted}\" {AT_LOGIN}")
}

pub fn entry(exe: &str) -> Option<String> {
    (!exe.chars().any(char::is_control)).then(|| {
        format!(
            "[Desktop Entry]\nType=Application\nName=SAYA\n{}\nTerminal=false\n",
            exec(exe)
        )
    })
}

pub fn state(content: Option<&str>, exe: &str) -> State {
    let Some(content) = content else {
        return State::Off;
    };
    let has = |wanted: &str| content.lines().any(|line| line.trim() == wanted);
    if !has(&exec(exe)) {
        State::Off
    } else if has("Hidden=true") || has("X-GNOME-Autostart-enabled=false") {
        State::TurnedOffBySystem
    } else {
        State::On
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = "/home/a b/Apps/SAYA.AppImage";

    #[test]
    fn quotes_the_program_and_asks_for_a_login_start() {
        let text = entry(EXE).unwrap();
        assert!(text.starts_with("[Desktop Entry]\n"));
        assert!(text.contains("\nExec=\"/home/a b/Apps/SAYA.AppImage\" --at-login\n"));
    }

    #[test]
    fn escapes_what_the_exec_line_reads_specially() {
        let text = entry(r#"/o/$x `y` "z" \w %f"#).unwrap();
        let line = text.lines().find(|l| l.starts_with("Exec=")).unwrap();
        assert_eq!(
            line,
            r#"Exec="/o/\\$x \\`y\\` \\"z\\" \\\\w %%f" --at-login"#
        );
    }

    #[test]
    fn refuses_a_path_that_would_add_lines() {
        assert_eq!(entry("/a\nExec=/bin/sh"), None);
    }

    #[test]
    fn is_on_only_for_this_program_and_not_switched_off() {
        let text = entry(EXE).unwrap();
        assert_eq!(state(Some(&text), EXE), State::On);
        assert_eq!(state(None, EXE), State::Off);
        assert_eq!(state(Some(&text), "/elsewhere/saya"), State::Off);
        for switch in ["Hidden=true", "X-GNOME-Autostart-enabled=false"] {
            let off = format!("{text}{switch}\n");
            assert_eq!(state(Some(&off), EXE), State::TurnedOffBySystem, "{switch}");
        }
    }
}
