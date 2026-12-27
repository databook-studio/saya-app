//! The value under the user's `Run` registry key, and the switch Task Manager keeps beside it.

use super::State;
use crate::reach::plan::AT_LOGIN;

/// The value's name, which the uninstaller removes.
#[cfg(windows)]
pub const NAME: &str = "SAYA";

pub fn command(exe: &str) -> Option<String> {
    let bad = |c: char| c == '"' || c.is_control();
    (!exe.chars().any(bad)).then(|| format!("\"{exe}\" {AT_LOGIN}"))
}

/// `approved` is the `StartupApproved` value: an odd first byte means switched off.
pub fn state(value: Option<&str>, approved: Option<&[u8]>, exe: &str) -> State {
    if value.is_none() || value != command(exe).as_deref() {
        return State::Off;
    }
    match approved.and_then(|bytes| bytes.first()) {
        Some(first) if first % 2 == 1 => State::TurnedOffBySystem,
        _ => State::On,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = r"C:\Users\A B\AppData\Local\SAYA\saya-desktop.exe";

    #[test]
    fn quotes_the_program() {
        let line = command(EXE).unwrap();
        assert_eq!(line, format!("\"{EXE}\" --at-login"));
        assert_eq!(command("C:\\a\"b.exe"), None);
    }

    #[test]
    fn follows_the_value_and_task_managers_switch() {
        let ours = command(EXE).unwrap();
        let value = Some(ours.as_str());
        assert_eq!(state(value, None, EXE), State::On);
        assert_eq!(state(value, Some(&[2, 0, 0, 0]), EXE), State::On);
        assert_eq!(state(value, Some(&[6, 0, 0, 0]), EXE), State::On);
        assert_eq!(
            state(value, Some(&[3, 0, 0, 0]), EXE),
            State::TurnedOffBySystem
        );
        assert_eq!(state(None, None, EXE), State::Off);
        assert_eq!(
            state(Some("\"C:\\other.exe\" --at-login"), None, EXE),
            State::Off
        );
    }
}
