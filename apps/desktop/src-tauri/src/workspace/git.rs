//! Read-only git views through the `git` CLI: a fixed argv, `-C <folder>`, no shell. The
//! webview only ever supplies a workspace-relative path, placed after `--` as a literal
//! pathspec, never a flag. Repository config that could run programs (fsmonitor, external
//! diff, textconv) is switched off, and `git_trust` refuses a folder whose other settings could
//! run one unless the user trusted them.

use std::io::Read as _;
use std::path::Path;
use std::process::Stdio;
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use serde::Serialize;

use super::git_trust::guard;
use super::guard::checked_relative;
use crate::error::AppError;

pub const MAX_FILES: usize = 200;
pub const GIT_TIMEOUT: Duration = Duration::from_secs(10);
pub const MAX_DIFF_BYTES: usize = 512 * 1024;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Change {
    pub path: String,
    /// One letter: M modified, A added, D deleted, U untracked, T type change, C conflict.
    pub status: String,
    pub added: Option<u32>,
    pub removed: Option<u32>,
    /// Part of the change is in the index (the file's box is ticked).
    pub staged: bool,
    /// Part of the change is still only in the working tree.
    pub unstaged: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Status {
    pub changes: Vec<Change>,
    pub truncated: bool,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Diff {
    pub text: String,
    pub truncated: bool,
}

fn git(root: &Path, args: &[&str], cap: usize) -> Option<(Vec<u8>, bool)> {
    guard(root).ok()?;
    run_git(crate::os::git(), root, args, cap, GIT_TIMEOUT)
}

fn run_git(
    program: &Path,
    root: &Path,
    args: &[&str],
    cap: usize,
    timeout: Duration,
) -> Option<(Vec<u8>, bool)> {
    let mut child = super::git_command::at(program, root)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .ok()?;
    let stdout = child.stdout.take()?;
    let child = Arc::new(Mutex::new(child));
    // A watchdog ends a git that hangs: it kills the process once the time is up, which
    // closes the pipe and ends the read below.
    let (done, wait) = mpsc::channel::<()>();
    let watched = Arc::clone(&child);
    std::thread::spawn(move || {
        if wait.recv_timeout(timeout) == Err(mpsc::RecvTimeoutError::Timeout)
            && let Ok(mut c) = watched.lock()
        {
            let _ = c.kill();
        }
    });
    let mut out = Vec::new();
    let read = stdout.take(cap as u64 + 1).read_to_end(&mut out);
    let _ = done.send(());
    read.ok()?;
    let truncated = out.len() > cap;
    out.truncate(cap);
    let mut child = child.lock().ok()?;
    if truncated {
        let _ = child.kill();
    }
    let status = child.wait().ok()?;
    // `diff --no-index` exits 1 when the files differ; treat only >1 or a signal as failure.
    (status.code().is_some_and(|c| c <= 1) || truncated).then_some((out, truncated))
}

fn text(bytes: Vec<u8>) -> String {
    String::from_utf8_lossy(&bytes).into_owned()
}

/// The current branch, the short commit when detached, or None outside a repository.
pub fn branch(root: &Path) -> Option<String> {
    let (out, _) = git(root, &["rev-parse", "--abbrev-ref", "HEAD"], 4096)?;
    let name = text(out).trim().to_string();
    match name.as_str() {
        "" => None,
        "HEAD" => git(root, &["rev-parse", "--short", "HEAD"], 64)
            .map(|(o, _)| text(o).trim().to_string())
            .filter(|s| !s.is_empty()),
        _ => Some(name),
    }
}

/// Why there is no status: no git on this computer, or no repository here.
fn status_failure(program: &Path) -> AppError {
    let probe = super::git_command::version(program)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status();
    match probe {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            AppError::NotFound(super::git_exec::NO_GIT.into())
        }
        _ => AppError::Workspace("not a git repository".into()),
    }
}

/// Changed files in the working tree against HEAD, with line counts.
pub fn status(root: &Path) -> Result<Status, AppError> {
    guard(root)?; // first, so that the reason reaches the pane
    let (raw, _) = git(
        root,
        &[
            "status",
            "--porcelain=v1",
            "-z",
            "--no-renames",
            "--untracked-files=normal",
        ],
        4 * 1024 * 1024,
    )
    .ok_or_else(|| status_failure(crate::os::git()))?;
    let mut changes = parse_status(&text(raw));
    let truncated = changes.len() > MAX_FILES;
    changes.truncate(MAX_FILES);
    if let Some((nums, _)) = git(
        root,
        &[
            "diff",
            "--numstat",
            "-z",
            "--no-renames",
            "--no-ext-diff",
            "HEAD",
        ],
        4 * 1024 * 1024,
    ) {
        apply_numstat(&mut changes, &text(nums));
    }
    Ok(Status { changes, truncated })
}

pub fn parse_status(raw: &str) -> Vec<Change> {
    raw.split('\0')
        .filter(|r| r.len() > 3)
        .map(|r| {
            let (xy, path) = r.split_at(3);
            let (x, y) = (xy.as_bytes()[0] as char, xy.as_bytes()[1] as char);
            let status = match (x, y) {
                ('?', '?') => "U",
                ('U', _) | (_, 'U') | ('A', 'A') | ('D', 'D') => "C",
                ('A', _) => "A",
                ('D', _) | (_, 'D') => "D",
                ('T', _) | (_, 'T') => "T",
                _ => "M",
            };
            let tracked_in_index = !matches!(x, ' ' | '?' | 'U') && status != "C";
            Change {
                path: path.to_string(),
                status: status.into(),
                added: None,
                removed: None,
                staged: tracked_in_index,
                unstaged: y != ' ',
            }
        })
        .collect()
}

fn apply_numstat(changes: &mut [Change], raw: &str) {
    for record in raw.split('\0').filter(|r| !r.is_empty()) {
        let mut parts = record.splitn(3, '\t');
        let (Some(a), Some(r), Some(path)) = (parts.next(), parts.next(), parts.next()) else {
            continue;
        };
        if let Some(change) = changes.iter_mut().find(|c| c.path == path) {
            change.added = a.parse().ok();
            change.removed = r.parse().ok();
        }
    }
}

/// The unified diff of one file against HEAD (untracked files against nothing), capped.
pub fn diff(root: &Path, rel: &str, untracked: bool) -> Result<Diff, AppError> {
    let rel = checked_relative(rel)?;
    let rel = rel.to_string_lossy();
    if rel.is_empty() || rel.starts_with(':') {
        return Err(AppError::Denied("invalid path".into()));
    }
    guard(root)?;
    let literal = format!(":(literal){rel}");
    let args: Vec<&str> = if untracked {
        vec![
            "diff",
            "--no-index",
            "--no-ext-diff",
            "--no-textconv",
            "--",
            "/dev/null",
            &rel,
        ]
    } else {
        vec![
            "diff",
            "--no-ext-diff",
            "--no-textconv",
            "--no-renames",
            "HEAD",
            "--",
            &literal,
        ]
    };
    let (out, truncated) = git(root, &args, MAX_DIFF_BYTES)
        .ok_or_else(|| AppError::Workspace("could not read the diff".into()))?;
    Ok(Diff {
        text: text(out),
        truncated,
    })
}

#[cfg(test)]
#[path = "git_tests.rs"]
mod tests;
