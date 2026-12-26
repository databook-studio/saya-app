//! What a copy holds that would go with it: work that exists nowhere else, and the files Git
//! ignores, which no status calls work and a removal deletes all the same.

use std::path::Path;

use serde::Serialize;

use super::git_exec::{line, run_ok};
use super::worktree_record::Record;
use crate::error::AppError;

fn workspace(what: &str) -> AppError {
    AppError::Workspace(what.to_string())
}

/// What stands in the way of a clean removal.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Unsaved {
    pub changed_files: usize,
    pub unmerged_commits: usize,
    /// Up to three files or folders Git ignores that nothing obviously rebuilds, and how many
    /// more there are. They are not work in Git's eyes, and go with the copy all the same.
    pub ignored: Vec<String>,
    pub ignored_more: usize,
}

/// Folders and files that a build or the system makes again.
const REBUILT: [&str; 6] = [
    "node_modules",
    "target",
    "__pycache__",
    ".venv",
    "venv",
    ".DS_Store",
];
const NAMED: usize = 3;

fn ignored(wt: &Path) -> Result<Vec<String>, AppError> {
    // `matching` names what the rules matched, not a folder that merely holds only such things.
    let listed = run_ok(
        wt,
        &[
            "status",
            "--porcelain",
            "-z",
            "--ignored=matching",
            "--untracked-files=normal",
        ],
    )?;
    Ok(listed
        .split('\0')
        .filter_map(|entry| entry.strip_prefix("!! "))
        .filter(|entry| {
            let last = entry.trim_end_matches('/').rsplit('/').next();
            !last.is_some_and(|name| REBUILT.contains(&name))
        })
        .map(str::to_string)
        .collect())
}

/// The sentence a question adds about them; empty when there are none.
pub fn ignored_text(u: &Unsaved) -> String {
    if u.ignored.is_empty() {
        return String::new();
    }
    let more = match u.ignored_more {
        0 => String::new(),
        n => format!(" and {n} more"),
    };
    format!(
        "Removing the copy also deletes files Git ignores in it: {}{more}.",
        u.ignored.join(", ")
    )
}

impl Unsaved {
    pub fn any(&self) -> bool {
        self.changed_files > 0 || self.unmerged_commits > 0
    }
}

pub(super) fn unsaved(record: &Record) -> Result<Unsaved, AppError> {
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
    let mut ignored = ignored(wt)?;
    let ignored_more = ignored.len().saturating_sub(NAMED);
    ignored.truncate(NAMED);
    Ok(Unsaved {
        changed_files: status.lines().count(),
        unmerged_commits: unmerged,
        // A name is the project's text: kept on one line and short.
        ignored: ignored.iter().map(|n| crate::shown::text(n, 60)).collect(),
        ignored_more,
    })
}
