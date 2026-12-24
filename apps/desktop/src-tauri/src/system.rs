//! The operating system and its version, for a problem report. Only a name, digits and the
//! processor kind come out: nothing that could name the person or their computer.

#[cfg(test)]
#[path = "system_tests.rs"]
mod tests;

const MAX_NAME: usize = 48;

/// Digits and dots, such as `15.2`.
fn number(text: &str) -> Option<&str> {
    let ok = !text.is_empty()
        && text.len() <= MAX_NAME
        && text.chars().all(|c| c.is_ascii_digit() || c == '.');
    ok.then_some(text)
}

fn name(text: &str) -> Option<&str> {
    let ok = !text.is_empty()
        && text.len() <= MAX_NAME
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || " .-_!".contains(c));
    ok.then_some(text)
}

/// From `SystemVersion.plist`.
#[cfg_attr(not(any(target_os = "macos", test)), allow(dead_code))]
fn mac(plist: &str) -> Option<String> {
    let after = plist.split_once("<key>ProductVersion</key>")?.1;
    let value = after.split_once("<string>")?.1.split_once("</string>")?.0;
    Some(format!("macOS {}", number(value)?))
}

/// From `/etc/os-release`.
#[cfg_attr(not(any(target_os = "linux", test)), allow(dead_code))]
fn linux(release: &str) -> Option<String> {
    let value = |key: &str| {
        release
            .lines()
            .find_map(|line| line.strip_prefix(key)?.strip_prefix('='))
            .map(|v| v.trim().trim_matches('"'))
    };
    let distribution = name(value("NAME")?)?;
    Some(match value("VERSION_ID").and_then(number) {
        Some(version) => format!("{distribution} {version}"),
        None => distribution.to_string(),
    })
}

/// From what `cmd /c ver` prints.
#[cfg_attr(not(any(windows, test)), allow(dead_code))]
fn windows(said: &str) -> Option<String> {
    let inside = said.split_once('[')?.1.split_once(']')?.0;
    let version = number(inside.split_whitespace().last()?)?;
    Some(format!("Windows {version}"))
}

#[cfg(target_os = "macos")]
fn version() -> Option<String> {
    mac(&std::fs::read_to_string("/System/Library/CoreServices/SystemVersion.plist").ok()?)
}

#[cfg(target_os = "linux")]
fn version() -> Option<String> {
    linux(&std::fs::read_to_string("/etc/os-release").ok()?)
}

#[cfg(windows)]
fn version() -> Option<String> {
    let said = crate::os::command("cmd")
        .args(["/c", "ver"])
        .output()
        .ok()?;
    windows(&String::from_utf8_lossy(&said.stdout))
}

#[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
fn version() -> Option<String> {
    None
}

/// Such as `macOS 15.2 (aarch64)`.
pub fn described() -> String {
    let known = version().unwrap_or_else(|| std::env::consts::OS.to_string());
    format!("{known} ({})", std::env::consts::ARCH)
}
