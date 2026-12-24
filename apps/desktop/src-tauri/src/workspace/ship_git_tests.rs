use super::super::git_exec::test_support::{git, out, repo};
use super::*;
use std::path::PathBuf;

/// A repository with a local bare repository as `origin`.
fn with_origin() -> (tempfile::TempDir, tempfile::TempDir, PathBuf, PathBuf) {
    let work = repo();
    let bare = tempfile::tempdir().unwrap();
    let w = crate::os::canonical(work.path()).unwrap();
    let b = crate::os::canonical(bare.path()).unwrap();
    git(&b, &["init", "-q", "--bare", "-b", "main"]);
    git(&w, &["remote", "add", "origin", b.to_str().unwrap()]);
    // A local remote runs that repository's hooks on a push, so the user has to trust it.
    crate::workspace::git_trust::inspect(&w).unwrap().trust();
    (work, bare, w, b)
}

#[test]
fn the_plan_names_the_branch_the_remote_and_whether_it_is_the_default() {
    let (_w, _b, w, b) = with_origin();
    let on_main = plan(&w).unwrap();
    assert_eq!(on_main.branch, "main");
    assert_eq!(on_main.remote, "origin");
    assert_eq!(on_main.urls, [b.to_str().unwrap()]);
    assert!(on_main.is_default);
    git(&w, &["switch", "-q", "-c", "feature/x"]);
    assert!(!plan(&w).unwrap().is_default);
}

#[test]
fn the_remotes_own_default_branch_wins_over_the_usual_names() {
    let (_w, _b, w, _p) = with_origin();
    git(&w, &["push", "-q", "origin", "main"]);
    git(&w, &["switch", "-q", "-c", "trunk"]);
    git(&w, &["push", "-q", "origin", "trunk"]);
    git(&w, &["fetch", "-q", "origin"]);
    git(&w, &["remote", "set-head", "origin", "trunk"]);
    assert!(plan(&w).unwrap().is_default, "trunk is origin/HEAD");
    git(&w, &["switch", "-q", "main"]);
    assert!(!plan(&w).unwrap().is_default, "main is not, here");
}

#[test]
fn a_folder_with_no_origin_or_no_branch_has_no_plan() {
    let d = repo();
    let p = crate::os::canonical(d.path()).unwrap();
    assert!(matches!(plan(&p), Err(AppError::Denied(m)) if m.contains("origin")));
    let (_w, _b, w, _p) = with_origin();
    git(&w, &["switch", "-q", "--detach", "HEAD"]);
    assert!(matches!(plan(&w), Err(AppError::Denied(m)) if m.contains("branch")));
}

#[test]
fn a_local_remote_that_was_not_trusted_is_refused_and_says_why() {
    let (_w, _b, w, _p) = with_origin();
    let other = tempfile::tempdir().unwrap();
    git(
        &w,
        &[
            "remote",
            "set-url",
            "origin",
            other.path().to_str().unwrap(),
        ],
    );
    assert!(matches!(plan(&w), Err(AppError::Denied(m)) if m.contains("remote.origin.url")));
}

#[test]
fn push_publishes_the_branch_and_sets_its_upstream() {
    let (_w, _b, w, b) = with_origin();
    git(&w, &["switch", "-q", "-c", "feature/x"]);
    let p = plan(&w).unwrap();
    push(&w, &p, PUSH_TIMEOUT).unwrap();
    assert!(out(&b, &["branch", "--list", "feature/x"]).contains("feature/x"));
    assert_eq!(
        out(&w, &["rev-parse", "--abbrev-ref", "feature/x@{u}"]),
        "origin/feature/x"
    );
}

#[test]
fn push_never_forces_a_diverged_branch() {
    let (_w, _b, w, b) = with_origin();
    git(&w, &["switch", "-q", "-c", "feature/x"]);
    std::fs::write(w.join("a.txt"), "one\nremote\n").unwrap();
    git(&w, &["commit", "-q", "-am", "remote side"]);
    push(&w, &plan(&w).unwrap(), PUSH_TIMEOUT).unwrap();
    let remote_tip = out(&b, &["rev-parse", "feature/x"]);
    git(&w, &["reset", "-q", "--hard", "HEAD~1"]);
    std::fs::write(w.join("a.txt"), "one\nlocal\n").unwrap();
    git(&w, &["commit", "-q", "-am", "local side"]);
    assert!(push(&w, &plan(&w).unwrap(), PUSH_TIMEOUT).is_err());
    assert_eq!(out(&b, &["rev-parse", "feature/x"]), remote_tip);
}

#[cfg(unix)]
#[test]
fn a_push_hook_does_not_run() {
    use std::os::unix::fs::PermissionsExt as _;
    let (_w, _b, w, _p) = with_origin();
    let hook = w.join(".git/hooks/pre-push");
    std::fs::create_dir_all(hook.parent().unwrap()).unwrap();
    std::fs::write(
        &hook,
        format!("#!/bin/sh\ntouch '{}/ran'\nexit 1\n", w.display()),
    )
    .unwrap();
    std::fs::set_permissions(&hook, std::fs::Permissions::from_mode(0o755)).unwrap();
    git(&w, &["switch", "-q", "-c", "feature/x"]);
    push(&w, &plan(&w).unwrap(), PUSH_TIMEOUT).unwrap();
    assert!(!w.join("ran").exists());
}

#[test]
fn push_only_ever_targets_the_branch_in_the_plan() {
    let (_w, _b, w, b) = with_origin();
    git(&w, &["branch", "other"]);
    git(&w, &["switch", "-q", "-c", "feature/x"]);
    push(&w, &plan(&w).unwrap(), PUSH_TIMEOUT).unwrap();
    assert!(out(&b, &["branch", "--list", "other"]).is_empty());
    assert!(out(&b, &["branch", "--list", "main"]).is_empty());
}
