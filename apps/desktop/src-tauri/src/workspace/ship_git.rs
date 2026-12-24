//! What "Push branch" needs from git: the current branch, the `origin` remote, whether the
//! branch is the remote's default, and one fixed push. No forced pushes, no other remote.

use std::path::Path;
use std::time::Duration;

use super::git_command::allow_protocols;
use super::git_exec::{WRITE_TIMEOUT, line, lines_of, run, run_with};
use crate::error::AppError;

const REMOTE: &str = "origin";

pub const PUSH_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PushPlan {
    pub branch: String,
    pub remote: String,
    /// Every address git would push to, as git itself resolves them.
    pub urls: Vec<String>,
    pub is_default: bool,
}

fn denied(what: &str) -> AppError {
    AppError::Denied(what.to_string())
}

fn ask_git(root: &Path, args: &[&str]) -> Option<String> {
    let done = run(crate::os::git(), root, args, WRITE_TIMEOUT).ok()?;
    let text = line(&done.out).to_string();
    (done.ok && !text.is_empty()).then_some(text)
}

/// The remote's own default branch when git knows it, else the two usual names.
fn is_default(root: &Path, branch: &str) -> bool {
    match ask_git(
        root,
        &["symbolic-ref", "--short", "refs/remotes/origin/HEAD"],
    ) {
        Some(head) => head.strip_prefix("origin/") == Some(branch),
        None => branch == "main" || branch == "master",
    }
}

/// What a push would do, read before anything is asked or run.
pub fn plan(root: &Path) -> Result<PushPlan, AppError> {
    super::git_trust::guard(root)?; // first, so that the reason reaches the user
    let branch = ask_git(root, &["symbolic-ref", "--quiet", "--short", "HEAD"])
        .ok_or_else(|| denied("Switch to a branch first: this folder is not on one."))?;
    let urls = ask_git(root, &["remote", "get-url", "--push", "--all", REMOTE])
        .ok_or_else(|| denied("This folder has no remote named origin."))?;
    Ok(PushPlan {
        is_default: is_default(root, &branch),
        branch,
        remote: REMOTE.to_string(),
        urls: lines_of(&urls).map(str::to_string).collect(),
    })
}

/// `git push -u origin refs/heads/<b>:refs/heads/<b>`: one branch, to the same name, with no
/// force, to exactly the addresses in `shown`. The full ref cannot be read as an option.
pub fn push(root: &Path, shown: &PushPlan, timeout: Duration) -> Result<(), AppError> {
    if plan(root)? != *shown {
        return Err(denied(
            "The branch or its remote changed while you were asked. Nothing was pushed.",
        ));
    }
    let spec = format!("refs/heads/{0}:refs/heads/{0}", shown.branch);
    super::ship_lfs::check(root, &shown.branch)?;
    let protocols = super::git_trust::protocols(root, &shown.urls)?;
    let done = run_with(
        crate::os::git(),
        root,
        &["push", "-u", REMOTE, &spec],
        timeout,
        |command| allow_protocols(command, &protocols),
    )?;
    if done.ok {
        return Ok(());
    }
    Err(AppError::Workspace(match (done.code, done.err.as_str()) {
        (None, _) => "The push took too long and was stopped.".into(),
        (_, "") => "The push did not go through.".into(),
        (_, message) => message.to_string(),
    }))
}

#[cfg(test)]
#[path = "ship_git_tests.rs"]
mod tests;
