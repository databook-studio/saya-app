//! Asking the login shell, bounded in time and size, with its process group ended after.

use std::ffi::{OsStr, OsString};
use std::io::Read as _;
use std::os::unix::process::CommandExt as _;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

const LIMIT: Duration = Duration::from_secs(5);
const MAX_OUTPUT: usize = 64 * 1024;
const MAX_FOLDERS: usize = 256;
/// Around the answer, since start files print things of their own.
const MARK: &str = "__SAYA_PATH__";

pub fn path() -> Option<String> {
    let shell = account_shell()?;
    ask(&shell, &[], LIMIT)
}

/// The shell of the account record, not `$SHELL`, which whatever started the app can set.
fn account_shell() -> Option<PathBuf> {
    let user = std::env::var("USER").ok().filter(|u| !u.contains('/'))?;
    let mut command = if cfg!(target_os = "macos") {
        let mut c = crate::os::command("/usr/bin/dscl");
        c.args([".", "-read", &format!("/Users/{user}"), "UserShell"]);
        c
    } else {
        let mut c = crate::os::command("/usr/bin/getent");
        c.args(["passwd", &user]);
        c
    };
    let out = bounded(&mut command, LIMIT, |_| false)?;
    shell_of(&String::from_utf8_lossy(&out))
}

/// The shell in `dscl`'s `UserShell: /bin/zsh` or the last field of a `passwd` line.
pub fn shell_of(record: &str) -> Option<PathBuf> {
    let line = record.lines().next()?.trim();
    let shell = line
        .strip_prefix("UserShell:")
        .or_else(|| line.rsplit(':').next())?
        .trim();
    let shell = PathBuf::from(shell);
    (shell.is_absolute() && shell.is_file()).then_some(shell)
}

/// Runs `shell` as a login, interactive shell (where most people set `PATH`) and reads what it
/// prints between the marks. `first` goes before the flags, for tests.
pub fn ask(shell: &Path, first: &[&OsStr], limit: Duration) -> Option<String> {
    let script = format!("echo {MARK}; /usr/bin/printenv PATH; echo {MARK}");
    let mut command = crate::os::command(shell);
    command.args(first).args(["-i", "-l", "-c", &script]);
    let out = bounded(&mut command, limit, |out| between(out).is_some())?;
    between(&out)
}

fn between(out: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(out);
    let mut parts = text.split(MARK);
    let (_, inner, _) = (parts.next()?, parts.next()?, parts.next()?);
    let inner = inner.trim();
    (!inner.is_empty()).then(|| inner.to_owned())
}

/// Standard output of `command`, with no terminal attached and in a process group of its own,
/// which is killed afterwards. `None` on a non-zero exit, too much output, or when neither
/// `enough` nor the end of output came within `limit`.
fn bounded(command: &mut Command, limit: Duration, enough: fn(&[u8]) -> bool) -> Option<Vec<u8>> {
    let deadline = Instant::now() + limit;
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .process_group(0)
        .spawn()
        .ok()?;
    let mut pipe = child.stdout.take()?;
    let (send, answer) = mpsc::channel();
    std::thread::spawn(move || {
        let (mut got, mut chunk) = (Vec::new(), [0u8; 4096]);
        while !enough(&got) && got.len() <= MAX_OUTPUT {
            match pipe.read(&mut chunk) {
                Ok(0) | Err(_) => break,
                Ok(n) => got.extend_from_slice(&chunk[..n]),
            }
        }
        let _ = send.send((got.len() <= MAX_OUTPUT).then_some(got));
    });
    let out = answer.recv_timeout(limit).ok().flatten();
    let mut status = None;
    while out.is_some() && Instant::now() < deadline {
        status = child.try_wait().ok().flatten();
        if status.is_some() {
            break;
        }
        std::thread::sleep(Duration::from_millis(10));
    }
    // Start files may have left things running, which would hold the pipe open.
    let group = format!("-{}", child.id());
    let _ = crate::os::command("/bin/kill")
        .args(["-KILL", "--", &group])
        .stderr(Stdio::null())
        .status();
    let _ = child.kill();
    let _ = child.wait();
    out.filter(|_| status.is_none_or(|s| s.success()))
}

/// `current` with the new absolute, existing folders of `found` after it; `None` if none are new.
pub fn merged(current: &OsStr, found: &str) -> Option<OsString> {
    let mut folders: Vec<PathBuf> = std::env::split_paths(current).collect();
    let before = folders.len();
    for folder in std::env::split_paths(found) {
        if folders.len() < MAX_FOLDERS
            && folder.is_absolute()
            && folder.is_dir()
            && !folders.contains(&folder)
        {
            folders.push(folder);
        }
    }
    (folders.len() > before)
        .then(|| std::env::join_paths(folders).ok())
        .flatten()
}
