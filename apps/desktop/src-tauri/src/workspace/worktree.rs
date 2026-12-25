//! One isolated worktree per chat. The app makes `<app-data>/worktrees/<repo>/<slug>-<hex>`
//! on a new `saya/<slug>-<hex>` branch from HEAD, remembers it in a Rust-side record, and
//! may later remove exactly those worktrees and delete exactly those branches. Names are
//! built here from a sanitised slug; the webview never supplies a flag, a path or a ref.

use std::collections::hash_map::RandomState;
use std::hash::{BuildHasher as _, Hasher as _};
use std::path::{Path, PathBuf};

use serde::Serialize;

use super::git_exec::{line, run_checkout, run_ok};
use super::git_trust;
use super::guard::Roots;
use super::worktree_record::{Record, Records};
use crate::error::AppError;

const MAX_SLUG: usize = 32;
const BRANCH_PREFIX: &str = "saya/";

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Created {
    pub path: String,
    pub branch: String,
    pub repo: String,
}

fn workspace(what: &str) -> AppError {
    AppError::Workspace(what.to_string())
}

/// How much of the hint is read at all: the first words of a long prompt are enough.
const HINT_READ_CHARS: usize = 256;

/// A branch-safe name from the first words of `hint` (the user's first prompt, so untrusted):
/// lowercase `a-z0-9` runs joined by single `-`, at most `MAX_SLUG` characters, never starting
/// or ending with `-`; "chat" when nothing usable is left.
pub fn slug(hint: &str) -> String {
    let mut out = String::with_capacity(MAX_SLUG + 1);
    for c in hint.chars().take(HINT_READ_CHARS) {
        if out.len() >= MAX_SLUG {
            break;
        }
        if c.is_ascii_alphanumeric() {
            out.push(c.to_ascii_lowercase());
        } else if !out.is_empty() && !out.ends_with('-') {
            out.push('-');
        }
    }
    out.truncate(MAX_SLUG);
    let trimmed = out.trim_end_matches('-');
    if trimmed.is_empty() {
        "chat".into()
    } else {
        trimmed.into()
    }
}

fn four_hex() -> String {
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u128(
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos()),
    );
    format!("{:04x}", hasher.finish() & 0xffff)
}

/// A plain folder name for the repository: ASCII letters, digits, `-`, `_`, `.`.
fn repo_dir_name(repo: &Path) -> String {
    let name: String = repo
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || "-_.".contains(c) {
                c
            } else {
                '-'
            }
        })
        .collect();
    let name = name.trim_matches('.').to_string();
    if name.is_empty() { "repo".into() } else { name }
}

/// Makes a worktree of the repository whose top folder is `repo`, under `base`.
pub fn create(
    base: &Path,
    repo: &Path,
    hint: &str,
    records: &Records,
    roots: &Roots,
) -> Result<Created, AppError> {
    git_trust::guard(repo)?; // first, so that the reason reaches the user
    let top = run_ok(repo, &["rev-parse", "--show-toplevel"])
        .map_err(|_| workspace("this folder is not a git repository"))?;
    if crate::os::canonical(line(&top)).ok().as_deref() != Some(repo) {
        return Err(workspace(
            "open the top folder of the repository to use a worktree",
        ));
    }
    run_ok(repo, &["rev-parse", "--verify", "-q", "HEAD"])
        .map_err(|_| workspace("make a first commit before using worktrees"))?;
    let parent = base.join("worktrees").join(repo_dir_name(repo));
    std::fs::create_dir_all(&parent)
        .map_err(|_| workspace("could not make the worktree folder"))?;
    let slug = slug(hint);
    for _ in 0..8 {
        let leaf = format!("{slug}-{}", four_hex());
        let dir = parent.join(&leaf);
        let branch = format!("{BRANCH_PREFIX}{leaf}");
        if dir.exists() {
            continue;
        }
        let Some(dir_text) = dir.to_str() else {
            return Err(workspace("the worktree location is not valid text"));
        };
        if run_ok(
            repo,
            &[
                "rev-parse",
                "--verify",
                "-q",
                &format!("refs/heads/{branch}"),
            ],
        )
        .is_ok()
        {
            continue;
        }
        run_checkout(
            repo,
            &["worktree", "add", "-q", "-b", &branch, dir_text, "HEAD"],
        )?;
        let real =
            crate::os::canonical(&dir).map_err(|_| workspace("the worktree was not created"))?;
        let record = Record {
            path: real.to_string_lossy().into_owned(),
            branch: branch.clone(),
            repo: repo.to_string_lossy().into_owned(),
        };
        if !records.add(record.clone()) {
            let _ = run_ok(repo, &["worktree", "remove", "--force", dir_text]);
            let _ = run_ok(repo, &["branch", "-D", &branch]);
            return Err(workspace("too many worktrees; remove some first"));
        }
        git_trust::inherit(repo, &real);
        // The user's repo is already a workspace; its worktree is the same project.
        roots.grant(&real)?;
        return Ok(Created {
            path: record.path,
            branch,
            repo: record.repo,
        });
    }
    Err(workspace("could not find a free worktree name"))
}

/// What stands in the way of a clean removal.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unsaved {
    pub changed_files: usize,
    pub unmerged_commits: usize,
}

impl Unsaved {
    pub fn any(&self) -> bool {
        self.changed_files > 0 || self.unmerged_commits > 0
    }
}

pub fn unsaved(record: &Record) -> Result<Unsaved, AppError> {
    let wt = Path::new(&record.path);
    let status = run_ok(wt, &["status", "--porcelain", "--untracked-files=normal"])?;
    // The app's branch, and whatever the copy has checked out: a detached HEAD is on none.
    let head = run_ok(wt, &["rev-parse", "HEAD"])?;
    let mut unmerged = 0;
    for tip in [format!("refs/heads/{}", record.branch), line(&head).into()] {
        let range = format!("HEAD..{tip}");
        let ahead = run_ok(Path::new(&record.repo), &["rev-list", "--count", &range])?;
        let ahead = ahead
            .trim()
            .parse()
            .map_err(|_| workspace("git could not say what the worktree holds"))?;
        unmerged = unmerged.max(ahead);
    }
    Ok(Unsaved {
        changed_files: status.lines().count(),
        unmerged_commits: unmerged,
    })
}

/// The record of a copy the app made: the only kind it may look into or remove.
pub fn record(path: &Path, records: &Records) -> Result<Record, AppError> {
    let record = records
        .find(path)
        .ok_or_else(|| AppError::Denied("the app did not create that worktree".into()))?;
    if !record.branch.starts_with(BRANCH_PREFIX) {
        return Err(AppError::Denied(
            "the app did not create that branch".into(),
        ));
    }
    Ok(record)
}

/// What a copy holds that exists nowhere else. An error when that cannot be told.
pub fn holds(path: &Path, records: &Records) -> Result<Unsaved, AppError> {
    let record = record(path, records)?;
    git_trust::guard(Path::new(&record.path))?;
    unsaved(&record)
}

/// Removes a copy only when nothing would be lost. False, and untouched, otherwise.
pub fn remove_clean(path: &Path, records: &Records) -> Result<bool, AppError> {
    holds(path, records)?;
    remove(path, records, |_| false)
}

/// Removes an app-created worktree and its app-created branch. `confirm_unsaved` is asked
/// only when there are uncommitted files or commits that exist on no other branch; refusing
/// it leaves everything as it was. Returns whether the worktree was removed.
pub fn remove(
    path: &Path,
    records: &Records,
    confirm_unsaved: impl FnOnce(&Unsaved) -> bool,
) -> Result<bool, AppError> {
    let record = self::record(path, records)?;
    let repo = PathBuf::from(&record.repo);
    let pending = unsaved(&record)?;
    if pending.any() && !confirm_unsaved(&pending) {
        return Ok(false);
    }
    git_trust::guard(Path::new(&record.path))?; // git reads the worktree's settings too
    run_ok(&repo, &["worktree", "remove", "--force", &record.path])?;
    records.forget(path);
    let _ = run_ok(&repo, &["worktree", "prune"]);
    run_ok(&repo, &["branch", "-D", &record.branch])?;
    Ok(true)
}

#[cfg(test)]
#[path = "worktree_tests.rs"]
mod tests;
