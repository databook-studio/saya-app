//! The app's push runs no hooks, so the step in which Git LFS uploads the large files is
//! skipped: the commits would arrive with pointers to files the server does not have. Such a
//! push is refused. Running `git lfs push` here would mean trusting LFS's own addresses too.

use std::path::Path;

use super::git_command;
use super::git_exec::{Run, WRITE_TIMEOUT, lines_of, run_capped};
use crate::error::AppError;

/// Bounds on what is read of the commits to be pushed.
const LIST_CAP: usize = 8 * 1024 * 1024;
const CONTENT_CAP: usize = 16 * 1024 * 1024;

/// How every pointer file begins. A pointer is small: under 1024 bytes.
const POINTER: &str = "version https://git-lfs.github.com/spec/";

fn read(root: &Path, args: &[&str], input: Option<String>, cap: usize) -> Result<Run, AppError> {
    let mut command = git_command::at(crate::os::git(), root);
    command.args(args);
    let done = run_capped(command, input.map(String::into_bytes), WRITE_TIMEOUT, cap)?;
    if !done.ok || done.out.len() >= cap {
        return Err(AppError::Denied(
            "SAYA could not check these commits for Git LFS files, so it has not pushed. Push \
             from a terminal instead."
                .into(),
        ));
    }
    Ok(done)
}

/// Refuses when the commits of `branch` that `origin` does not have hold an LFS pointer.
pub fn check(root: &Path, branch: &str) -> Result<(), AppError> {
    super::git_trust::guard(root)?;
    let reference = format!("refs/heads/{branch}");
    let small = "--filter=blob:limit=1024";
    let args = [
        "rev-list",
        "--objects",
        small,
        &reference,
        "--not",
        "--remotes=origin",
    ];
    let listed = read(root, &args, None, LIST_CAP)?;
    let ids: String = lines_of(&listed.out)
        .filter_map(|line| line.split(' ').next())
        .map(|id| format!("{id}\n"))
        .collect();
    if ids.is_empty() {
        return Ok(());
    }
    let kinds = read(root, &["cat-file", "--batch-check"], Some(ids), LIST_CAP)?;
    let blobs: String = lines_of(&kinds.out)
        .filter_map(|line| {
            let mut parts = line.split(' ');
            let (id, kind, size) = (parts.next()?, parts.next()?, parts.next()?);
            let small = size.parse::<u32>().is_ok_and(|size| size < 1024);
            (kind == "blob" && small).then(|| format!("{id}\n"))
        })
        .collect();
    if blobs.is_empty() {
        return Ok(());
    }
    let contents = read(root, &["cat-file", "--batch"], Some(blobs), CONTENT_CAP)?;
    // Each file follows its `<id> blob <size>` line.
    let mut header = false;
    for line in lines_of(&contents.out) {
        if header && line.starts_with(POINTER) {
            return Err(AppError::Denied(format!(
                "These commits hold files stored with Git LFS, and SAYA's push would not upload \
                 them. Push from a terminal instead: git push -u origin {}",
                crate::shown::text(branch, 120)
            )));
        }
        header = line.split(' ').nth(1) == Some("blob");
    }
    Ok(())
}
