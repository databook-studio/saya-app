//! The two places Windows needs care, kept in one spot: child processes that must not flash a
//! console window, and canonical paths without the `\\?\` prefix.

#[cfg(test)]
#[path = "os_tests.rs"]
mod tests;

use std::ffi::OsStr;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::OnceLock;

/// A child process. On Windows a console program started by a windowed app opens a console
/// window of its own unless told not to; the flag gives it a hidden one, which its own
/// children inherit. (The engine's spawn gets the same flag from the shell plugin.)
pub fn command(program: impl AsRef<OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut command = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt as _;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        command.creation_flags(CREATE_NO_WINDOW);
    }
    command
}

/// `canonicalize`, but on Windows without the `\\?\` prefix: git, the terminal's shell, the
/// engine and the person reading the screen all expect `C:\...`. Every canonical path in the
/// app comes from here, so they stay comparable with each other.
pub fn canonical(path: impl AsRef<Path>) -> io::Result<PathBuf> {
    let real = path.as_ref().canonicalize()?;
    #[cfg(windows)]
    if let Some(plain) = real.to_str().and_then(strip_verbatim) {
        return Ok(PathBuf::from(plain));
    }
    Ok(real)
}

/// Where git looks for hooks when it must run none. Windows has no `/dev/null`: git would
/// read it as a folder on the current drive, which another user could create.
pub const NO_HOOKS: &str = if cfg!(windows) {
    "core.hooksPath=NUL"
} else {
    "core.hooksPath=/dev/null"
};

/// The git to run. On a Mac without the developer tools, `/usr/bin/git` is a stub that only
/// opens an installer window, and the app asks git about every folder it shows: there the
/// answer is a program that does not exist, which reads as "git is not installed".
pub fn git() -> &'static Path {
    static GIT: OnceLock<&str> = OnceLock::new();
    Path::new(GIT.get_or_init(|| {
        if cfg!(target_os = "macos") && first_git_is_a_stub() {
            ""
        } else {
            "git"
        }
    }))
}

fn first_git_is_a_stub() -> bool {
    let Some(path) = std::env::var_os("PATH") else {
        return false;
    };
    std::env::split_paths(&path)
        .map(|folder| folder.join("git"))
        .find(|candidate| candidate.is_file())
        .is_some_and(|git| installer_stub(&git, developer_dir().as_deref()))
}

/// The active developer folder; asking for it opens no window.
fn developer_dir() -> Option<PathBuf> {
    let out = command("/usr/bin/xcode-select")
        .arg("--print-path")
        .output()
        .ok()?;
    let text = String::from_utf8_lossy(&out.stdout).trim().to_owned();
    (out.status.success() && !text.is_empty()).then(|| PathBuf::from(text))
}

/// Whether running `git` would only open macOS's installer: it is the system's stub and no
/// developer folder holds the real one.
pub fn installer_stub(git: &Path, developer_dir: Option<&Path>) -> bool {
    git == Path::new("/usr/bin/git")
        && !developer_dir.is_some_and(|dir| dir.join("usr/bin/git").is_file())
}

/// Names Windows treats as devices, whatever their extension.
pub fn reserved(name: &str) -> bool {
    let stem = name
        .split('.')
        .next()
        .unwrap_or_default()
        .to_ascii_uppercase();
    matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (stem.len() == 4
            && (stem.starts_with("COM") || stem.starts_with("LPT"))
            && stem.ends_with(|c: char| c.is_ascii_digit()))
}

/// `path` with this system's own separators: git writes `/` everywhere, Windows shows `\`.
pub fn written_path(path: &str) -> String {
    if cfg!(windows) {
        path.replace('/', "\\")
    } else {
        path.to_string()
    }
}

/// The ordinary form of a `\\?\C:\...` or `\\?\UNC\...` path; `None` when it is not one, or
/// when dropping the prefix would make Windows read it differently.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn strip_verbatim(path: &str) -> Option<String> {
    let rest = path.strip_prefix(r"\\?\")?;
    let (head, tail) = if let Some(share) = rest.strip_prefix(r"UNC\") {
        (r"\\", share)
    } else {
        let drive = rest.as_bytes();
        if drive.len() < 3 || !drive[0].is_ascii_alphabetic() || &drive[1..3] != b":\\" {
            return None;
        }
        ("", rest)
    };
    let changes = tail
        .split('\\')
        .skip(1)
        .filter(|part| !part.is_empty())
        .any(|part| part.ends_with('.') || part.ends_with(' ') || reserved(part));
    (!changes).then(|| format!("{head}{tail}"))
}
