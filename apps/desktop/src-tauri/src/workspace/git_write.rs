//! Git actions behind the Changes pane: stage, unstage, commit, discard, new branch. Every
//! one runs a fixed argv with `-C <folder>`; the only text the webview supplies is a
//! workspace-relative path (after `--`, as a literal pathspec), a commit message (the value
//! of `-m`) and a branch name (validated by git first). No push, no remote, no `git clean`.

use std::path::Path;

use serde::Serialize;

use super::git_exec::{WRITE_TIMEOUT, run, run_checkout, run_ok};
use super::guard::checked_relative;
use crate::error::AppError;

pub const MAX_PATHS: usize = 200;
const MAX_MESSAGE: usize = 10_000;
const MAX_BRANCH: usize = 200;
const MAX_BRANCHES: usize = 200;

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Commit {
    pub sha: String,
    pub subject: String,
}

fn denied(what: &str) -> AppError {
    AppError::Denied(what.to_string())
}

/// A workspace-relative path as a literal pathspec: no `..`, no magic prefix, never a flag.
fn literal(rel: &str) -> Result<String, AppError> {
    let checked = checked_relative(rel)?;
    let plain = checked.to_string_lossy();
    if plain.is_empty() || plain == "." || plain.starts_with(':') {
        return Err(denied("invalid path"));
    }
    Ok(format!(":(literal){plain}"))
}

fn literals(paths: &[String]) -> Result<Vec<String>, AppError> {
    if paths.is_empty() || paths.len() > MAX_PATHS {
        return Err(denied("choose between 1 and 200 files"));
    }
    paths.iter().map(|p| literal(p)).collect()
}

fn with_paths<'a>(head: &[&'a str], specs: &'a [String]) -> Vec<&'a str> {
    let mut argv: Vec<&str> = head.to_vec();
    argv.push("--");
    argv.extend(specs.iter().map(String::as_str));
    argv
}

pub fn stage(root: &Path, paths: &[String]) -> Result<(), AppError> {
    let specs = literals(paths)?;
    run_ok(root, &with_paths(&["add", "-A"], &specs)).map(drop)
}

pub fn stage_all(root: &Path) -> Result<(), AppError> {
    run_ok(root, &["add", "-A", "--", "."]).map(drop)
}

pub fn unstage(root: &Path, paths: &[String]) -> Result<(), AppError> {
    let specs = literals(paths)?;
    run_ok(root, &with_paths(&["reset", "-q"], &specs)).map(drop)
}

fn has_staged(root: &Path) -> Result<bool, AppError> {
    let done = run(
        crate::os::git(),
        root,
        &["diff", "--cached", "--quiet", "--no-ext-diff"],
        WRITE_TIMEOUT,
    )?;
    match done.code {
        Some(0) => Ok(false),
        Some(1) => Ok(true),
        _ => Err(AppError::Workspace("could not read what is staged".into())),
    }
}

pub fn last_commit(root: &Path) -> Option<Commit> {
    let out = run_ok(root, &["log", "-1", "--format=%h%x00%s"]).ok()?;
    let (sha, subject) = out.trim_end().split_once('\0')?;
    Some(Commit {
        sha: sha.to_string(),
        subject: subject.to_string(),
    })
}

/// Commits what is staged. Hooks are switched off; the author is the user's git config, and
/// git's own error comes back when there is none.
pub fn commit(root: &Path, message: &str) -> Result<Commit, AppError> {
    let message = message.trim();
    if message.is_empty() {
        return Err(denied("write a commit message"));
    }
    if message.len() > MAX_MESSAGE || message.contains('\0') {
        return Err(denied("that commit message is not valid"));
    }
    if !has_staged(root)? {
        return Err(denied("nothing is staged"));
    }
    run_ok(root, &["commit", "-q", "--no-verify", "-m", message])?;
    last_commit(root)
        .ok_or_else(|| AppError::Workspace("committed, but could not read it back".into()))
}

/// Whether `rel` is a tracked file (so a restore has something to restore it from).
fn is_tracked(root: &Path, spec: &str) -> Result<bool, AppError> {
    let r = run(
        crate::os::git(),
        root,
        &["ls-files", "--error-unmatch", "--", spec],
        WRITE_TIMEOUT,
    )?;
    Ok(r.ok)
}

/// Puts one tracked file back to HEAD, in the index and the working tree. Untracked files
/// are refused (there is nothing to restore them from, and nothing here deletes files).
pub fn discard(root: &Path, rel: &str) -> Result<(), AppError> {
    let spec = literal(rel)?;
    if !is_tracked(root, &spec)? {
        return Err(denied("only files git already tracks can be discarded"));
    }
    run_checkout(
        root,
        &[
            "restore",
            "--source=HEAD",
            "--staged",
            "--worktree",
            "--",
            &spec,
        ],
    )
    .map(drop)
}

/// Whether git accepts `name` as a branch name. Refused before git sees it: a leading `-`
/// (an option) and a leading `@` (`@{-1}` expands to another branch).
pub fn valid_branch(root: &Path, name: &str) -> Result<(), AppError> {
    let name = name.trim();
    if name.is_empty() || name.len() > MAX_BRANCH || name.contains('\0') {
        return Err(denied("that is not a valid branch name"));
    }
    if name.starts_with('-') || name.starts_with('@') {
        return Err(denied("that is not a valid branch name"));
    }
    let r = run(
        crate::os::git(),
        root,
        &["check-ref-format", "--branch", name],
        WRITE_TIMEOUT,
    )?;
    if r.ok && r.out.trim() == name {
        Ok(())
    } else {
        Err(denied("that is not a valid branch name"))
    }
}

/// Creates a branch at HEAD and switches to it; returns its name.
pub fn new_branch(root: &Path, name: &str) -> Result<String, AppError> {
    let name = name.trim();
    valid_branch(root, name)?;
    run_ok(root, &["switch", "-q", "-c", name])?;
    Ok(name.to_string())
}

/// The local branch names, at most `MAX_BRANCHES`, newest commit first.
pub fn branches(root: &Path) -> Result<Vec<String>, AppError> {
    let out = run_ok(
        root,
        &[
            "for-each-ref",
            "--sort=-committerdate",
            "--format=%(refname:short)",
            "refs/heads",
        ],
    )?;
    Ok(out
        .lines()
        .filter(|l| !l.is_empty())
        .take(MAX_BRANCHES)
        .map(str::to_string)
        .collect())
}

/// Switches to an existing local branch. The name must pass git's own check and be one of
/// `refs/heads` (no guessing a remote branch, no tag, no detaching); a tree with any
/// uncommitted or untracked change is refused so a switch can never lose work.
pub fn switch(root: &Path, name: &str) -> Result<String, AppError> {
    let name = name.trim();
    valid_branch(root, name)?;
    if !branches_all(root)?.iter().any(|b| b == name) {
        return Err(denied("that is not a local branch"));
    }
    if !run_ok(root, &["status", "--porcelain"])?.trim().is_empty() {
        return Err(denied(
            "this folder has uncommitted changes; commit or discard them before switching branches",
        ));
    }
    run_checkout(root, &["switch", "-q", "--no-guess", name])?;
    Ok(name.to_string())
}

fn branches_all(root: &Path) -> Result<Vec<String>, AppError> {
    let out = run_ok(
        root,
        &["for-each-ref", "--format=%(refname:short)", "refs/heads"],
    )?;
    Ok(out.lines().map(str::to_string).collect())
}

#[cfg(test)]
#[path = "git_write_tests.rs"]
mod tests;
