use super::super::git_exec::test_support::{git, out, repo};
use super::*;
use std::fs;

fn paths(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| s.to_string()).collect()
}

#[test]
fn stage_and_unstage_move_files_in_and_out_of_the_index() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    fs::write(p.join("sp ace.txt"), "changed\n").unwrap();
    fs::write(p.join("new.txt"), "n\n").unwrap();
    fs::remove_file(p.join("b.txt")).unwrap();
    stage(&p, &paths(&["a.txt", "sp ace.txt", "new.txt", "b.txt"])).unwrap();
    assert_eq!(
        out(&p, &["diff", "--cached", "--name-status"])
            .lines()
            .count(),
        4
    );
    unstage(&p, &paths(&["a.txt", "b.txt"])).unwrap();
    let staged = out(&p, &["diff", "--cached", "--name-only"]);
    assert!(staged.contains("new.txt") && staged.contains("sp ace.txt"));
    assert!(!staged.contains("a.txt") && !staged.contains("b.txt"));
    stage_all(&p).unwrap();
    assert_eq!(
        out(&p, &["status", "--porcelain"])
            .lines()
            .filter(|l| l.starts_with(' ') || l.starts_with('?'))
            .count(),
        0
    );
}

#[test]
fn a_path_that_looks_like_a_flag_is_only_ever_a_pathspec() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    fs::write(p.join("--output=x"), "q\n").unwrap();
    fs::write(p.join("-n"), "q\n").unwrap();
    stage(&p, &paths(&["--output=x", "-n"])).unwrap();
    assert!(!p.join("x").exists());
    let staged = out(&p, &["diff", "--cached", "--name-only"]);
    assert!(staged.contains("--output=x") && staged.contains("-n"));
    unstage(&p, &paths(&["--output=x"])).unwrap();
    assert!(!out(&p, &["diff", "--cached", "--name-only"]).contains("--output"));
}

#[test]
fn paths_that_leave_the_folder_or_use_pathspec_magic_are_refused() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    for bad in [
        "../a.txt",
        "/etc/passwd",
        "",
        ".",
        ":(top)a.txt",
        ":/",
        "a\0b",
    ] {
        assert!(stage(&p, &paths(&[bad])).is_err(), "{bad:?}");
        assert!(unstage(&p, &paths(&[bad])).is_err(), "{bad:?}");
        assert!(discard(&p, bad).is_err(), "{bad:?}");
    }
    assert!(stage(&p, &[]).is_err());
    assert!(stage(&p, &vec!["a.txt".to_string(); MAX_PATHS + 1]).is_err());
}

#[test]
fn a_glob_in_a_name_is_not_expanded() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    fs::write(p.join("b.txt"), "changed\n").unwrap();
    assert!(stage(&p, &paths(&["*.txt"])).is_err());
    assert_eq!(out(&p, &["diff", "--cached", "--name-only"]), "");
}

#[test]
fn commit_needs_a_message_and_something_staged_then_reports_the_commit() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    assert!(matches!(commit(&p, "  "), Err(AppError::Denied(_))));
    assert!(matches!(commit(&p, "msg"), Err(AppError::Denied(m)) if m.contains("staged")));
    stage(&p, &paths(&["a.txt"])).unwrap();
    let made = commit(&p, "--amend looks like a flag\n\nbody").unwrap();
    assert_eq!(made.subject, "--amend looks like a flag");
    assert_eq!(Some(made), last_commit(&p));
    assert_eq!(out(&p, &["rev-list", "--count", "HEAD"]), "2");
    assert!(commit(&p, &"x".repeat(10_001)).is_err());
}

#[cfg(unix)]
#[test]
fn commit_hooks_do_not_run() {
    use std::os::unix::fs::PermissionsExt as _;
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    let hook = p.join(".git/hooks/pre-commit");
    fs::create_dir_all(hook.parent().unwrap()).unwrap();
    fs::write(
        &hook,
        format!("#!/bin/sh\ntouch '{}/ran'\nexit 1\n", p.display()),
    )
    .unwrap();
    fs::set_permissions(&hook, fs::Permissions::from_mode(0o755)).unwrap();
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    stage(&p, &paths(&["a.txt"])).unwrap();
    commit(&p, "go").unwrap();
    assert!(!p.join("ran").exists());
}

#[test]
fn a_missing_author_shows_gits_own_error() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    git(&p, &["config", "--unset", "user.name"]);
    git(&p, &["config", "--unset", "user.email"]);
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    stage(&p, &paths(&["a.txt"])).unwrap();
    // The machine may have a global identity; only assert the shape when it has none.
    if let Err(AppError::Workspace(message)) = commit(&p, "go") {
        assert!(!message.is_empty());
    }
}

#[test]
fn discard_restores_tracked_files_only() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    stage(&p, &paths(&["a.txt"])).unwrap();
    fs::write(p.join("a.txt"), "changed again\n").unwrap();
    fs::remove_file(p.join("b.txt")).unwrap();
    fs::write(p.join("new.txt"), "keep me\n").unwrap();
    discard(&p, "a.txt").unwrap();
    discard(&p, "b.txt").unwrap();
    assert_eq!(fs::read_to_string(p.join("a.txt")).unwrap(), "one\n");
    assert_eq!(fs::read_to_string(p.join("b.txt")).unwrap(), "bee\n");
    assert_eq!(out(&p, &["status", "--porcelain"]), "?? new.txt");
    assert!(matches!(discard(&p, "new.txt"), Err(AppError::Denied(_))));
    assert_eq!(fs::read_to_string(p.join("new.txt")).unwrap(), "keep me\n");
}

#[test]
fn branch_names_are_checked_by_git_and_for_option_lookalikes() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    for bad in [
        "", "a b", "-x", "--force", "@", "@{-1}", "a..b", "a~1", "x.lock", "bad\0", "/lead",
    ] {
        assert!(valid_branch(&p, bad).is_err(), "{bad:?}");
        assert!(new_branch(&p, bad).is_err(), "{bad:?}");
    }
    assert_eq!(out(&p, &["branch", "--list"]).lines().count(), 1);
    assert_eq!(new_branch(&p, " feature/x ").unwrap(), "feature/x");
    assert_eq!(out(&p, &["rev-parse", "--abbrev-ref", "HEAD"]), "feature/x");
    assert!(new_branch(&p, "feature/x").is_err());
}

fn current(p: &Path) -> String {
    out(p, &["rev-parse", "--abbrev-ref", "HEAD"])
}

#[test]
fn switch_moves_a_clean_tree_to_an_existing_local_branch() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    git(&p, &["branch", "feature/x"]);
    assert_eq!(switch(&p, " feature/x ").unwrap(), "feature/x");
    assert_eq!(current(&p), "feature/x");
    assert_eq!(switch(&p, "main").unwrap(), "main");
}

#[test]
fn switch_refuses_a_dirty_tree_with_a_sentence() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    git(&p, &["branch", "other"]);
    fs::write(p.join("a.txt"), "changed\n").unwrap();
    let err = switch(&p, "other").unwrap_err().to_string();
    assert!(err.contains("uncommitted changes"), "{err}");
    assert_eq!(current(&p), "main");
    // Untracked files count too: a switch must never be the cause of a loss.
    fs::write(p.join("a.txt"), "one\n").unwrap();
    fs::write(p.join("new.txt"), "n\n").unwrap();
    assert!(switch(&p, "other").is_err());
    assert_eq!(current(&p), "main");
}

#[test]
fn switch_refuses_unknown_remote_only_and_malformed_names() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    git(&p, &["branch", "real"]);
    git(&p, &["tag", "v1"]);
    for bad in [
        "",
        "nope",
        "v1",
        "HEAD",
        "-x",
        "--detach",
        "@",
        "@{-1}",
        "a b",
        "a..b",
        "x.lock",
        "bad\0",
        "/lead",
        "origin/main",
        "refs/heads/real",
    ] {
        assert!(switch(&p, bad).is_err(), "{bad:?}");
    }
    assert_eq!(current(&p), "main");
}

#[test]
fn branches_lists_local_branches_only() {
    let d = repo();
    let p = d.path().canonicalize().unwrap();
    git(&p, &["branch", "feature/x"]);
    git(&p, &["tag", "v1"]);
    let mut names = branches(&p).unwrap();
    names.sort();
    assert_eq!(names, ["feature/x", "main"]);
}
