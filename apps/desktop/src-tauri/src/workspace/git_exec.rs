//! Runs one write-capable `git` with a fixed argv, no shell, a hardened environment and the
//! shared timeout. Unlike the read-only runner it keeps stderr, so git's own words (a missing
//! author, a refused branch name) reach the user. Hooks never run: `core.hooksPath` points at
//! the null device for every command.

use std::io::Read as _;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex, mpsc};
use std::time::Duration;

use crate::error::AppError;

/// Windows and fresh Macs often have no git.
pub const NO_GIT: &str =
    "git is not installed. Install it from https://git-scm.com, then restart SAYA.";
pub const WRITE_TIMEOUT: Duration = Duration::from_secs(10);
const OUT_CAP: usize = 256 * 1024;
const ERR_CAP: usize = 4 * 1024;

pub struct Run {
    pub ok: bool,
    pub code: Option<i32>,
    pub out: String,
    pub err: String,
}

fn fail(what: &str) -> AppError {
    AppError::Workspace(what.to_string())
}

fn take(mut from: impl std::io::Read, cap: usize) -> Vec<u8> {
    let mut kept = Vec::new();
    let _ = from.by_ref().take(cap as u64).read_to_end(&mut kept);
    // Keep draining so git never blocks on a full pipe; the timeout bounds the time.
    let _ = std::io::copy(&mut from, &mut std::io::sink());
    kept
}

pub fn run(program: &Path, root: &Path, args: &[&str], timeout: Duration) -> Result<Run, AppError> {
    run_with(program, root, args, timeout, |_| {})
}

/// `run`, with a rule of this one call changed by `adjust`.
pub fn run_with(
    program: &Path,
    root: &Path,
    args: &[&str],
    timeout: Duration,
    adjust: impl FnOnce(&mut Command),
) -> Result<Run, AppError> {
    // Read right before the call, so what was checked is what git uses.
    super::git_trust::guard(root)?;
    let mut command = super::git_command::at(program, root);
    command.args(args);
    adjust(&mut command);
    run_command(command, None, timeout).map_err(|e| match e {
        AppError::NotFound(_) => AppError::NotFound(NO_GIT.into()),
        other => other,
    })
}

/// Runs a fully built command with no shell: bounded output, a kill after `timeout`, and
/// `input` (when given) written to its stdin from a thread, then closed.
pub fn run_command(
    command: Command,
    input: Option<Vec<u8>>,
    timeout: Duration,
) -> Result<Run, AppError> {
    run_capped(command, input, timeout, OUT_CAP)
}

/// `run_command` with its own bound on how much of stdout is kept.
pub fn run_capped(
    mut command: Command,
    input: Option<Vec<u8>>,
    timeout: Duration,
    cap: usize,
) -> Result<Run, AppError> {
    let mut child = command
        .stdin(if input.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => AppError::NotFound("the program was not found".into()),
            _ => fail("the program could not be started"),
        })?;
    if let (Some(bytes), Some(mut stdin)) = (input, child.stdin.take()) {
        std::thread::spawn(move || {
            use std::io::Write as _;
            let _ = stdin.write_all(&bytes);
        });
    }
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| fail("git has no output"))?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| fail("git has no output"))?;
    let child = Arc::new(Mutex::new(child));
    let (done, wait) = mpsc::channel::<()>();
    let watched = Arc::clone(&child);
    std::thread::spawn(move || {
        if wait.recv_timeout(timeout) == Err(mpsc::RecvTimeoutError::Timeout)
            && let Ok(mut c) = watched.lock()
        {
            let _ = c.kill();
        }
    });
    let err_reader = std::thread::spawn(move || take(stderr, ERR_CAP));
    let out = take(stdout, cap);
    let err = err_reader.join().unwrap_or_default();
    let _ = done.send(());
    let status = child
        .lock()
        .map_err(|_| fail("git failed"))?
        .wait()
        .map_err(|_| fail("git failed"))?;
    Ok(Run {
        ok: status.success(),
        code: status.code(),
        out: String::from_utf8_lossy(&out).into_owned(),
        err: String::from_utf8_lossy(&err).trim().to_string(),
    })
}

/// git's output without the one line feed that ends it (git writes no carriage return, on
/// Windows either). Trimming more would change a path that ends in one.
pub fn line(out: &str) -> &str {
    out.strip_suffix('\n').unwrap_or(out)
}

/// The same for output of several lines; a carriage return stays with its line.
pub fn lines_of(out: &str) -> impl Iterator<Item = &str> {
    (!out.is_empty())
        .then(|| line(out).split('\n'))
        .into_iter()
        .flatten()
}

/// Runs git and turns a failure into an error carrying git's message (or a timeout note).
pub fn run_ok(root: &Path, args: &[&str]) -> Result<String, AppError> {
    said(run(crate::os::git(), root, args, WRITE_TIMEOUT)?)
}

/// `run_ok` for what the user asked to have checked out (see `allow_lazy_fetch`).
pub fn run_checkout(root: &Path, args: &[&str]) -> Result<String, AppError> {
    let adjust = super::git_command::allow_lazy_fetch;
    said(run_with(
        crate::os::git(),
        root,
        args,
        WRITE_TIMEOUT,
        adjust,
    )?)
}

fn said(result: Run) -> Result<String, AppError> {
    if result.ok {
        return Ok(result.out);
    }
    Err(AppError::Workspace(
        match (result.code, result.err.as_str()) {
            (None, _) => "git took too long and was stopped".into(),
            (_, "") => "git could not do that".into(),
            (_, message) => message.to_string(),
        },
    ))
}

#[cfg(test)]
pub(super) mod test_support {
    use std::path::Path;
    use std::process::{Command, Stdio};

    pub fn git(dir: &Path, args: &[&str]) {
        let ok = Command::new("git")
            .args([
                "-c",
                "user.name=t",
                "-c",
                "user.email=t@example.com",
                "-c",
                "commit.gpgsign=false",
                "-c",
                "protocol.file.allow=always",
            ])
            .arg("-C")
            .arg(dir)
            .args(args)
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .status()
            .unwrap()
            .success();
        assert!(ok, "git {args:?}");
    }

    /// A repository on `main` with one commit holding a.txt, b.txt and "sp ace.txt".
    pub fn repo() -> tempfile::TempDir {
        let d = tempfile::tempdir().unwrap();
        let p = crate::os::canonical(d.path()).unwrap();
        git(&p, &["init", "-q", "-b", "main"]);
        git(&p, &["config", "user.name", "t"]);
        git(&p, &["config", "user.email", "t@example.com"]);
        git(&p, &["config", "commit.gpgsign", "false"]);
        // Git for Windows rewrites line endings by default; these tests compare bytes.
        git(&p, &["config", "core.autocrlf", "false"]);
        std::fs::write(p.join("a.txt"), "one\n").unwrap();
        std::fs::write(p.join("b.txt"), "bee\n").unwrap();
        std::fs::write(p.join("sp ace.txt"), "s\n").unwrap();
        git(&p, &["add", "."]);
        git(&p, &["commit", "-q", "-m", "init"]);
        d
    }

    pub fn out(dir: &Path, args: &[&str]) -> String {
        let o = Command::new("git")
            .arg("-C")
            .arg(dir)
            .args(args)
            .output()
            .unwrap();
        String::from_utf8_lossy(&o.stdout).trim().to_string()
    }
}
