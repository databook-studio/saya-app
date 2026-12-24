use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use super::git_exec::test_support::{git, repo};
use super::git_trust;
use super::ship_git::{plan, push};

const POINTER: &str = "version https://git-lfs.github.com/spec/v1\n\
     oid sha256:0000000000000000000000000000000000000000000000000000000000000000\nsize 5\n";

/// A repository with a trusted local bare `origin`.
fn with_origin() -> (tempfile::TempDir, tempfile::TempDir, PathBuf, PathBuf) {
    let work = repo();
    let bare = tempfile::tempdir().unwrap();
    let w = crate::os::canonical(work.path()).unwrap();
    let b = crate::os::canonical(bare.path()).unwrap();
    git(&b, &["init", "-q", "--bare", "-b", "main"]);
    git(&w, &["remote", "add", "origin", b.to_str().unwrap()]);
    git_trust::inspect(&w).unwrap().trust();
    (work, bare, w, b)
}

fn commit(dir: &Path, name: &str, content: &str) {
    fs::write(dir.join(name), content).unwrap();
    git(dir, &["add", name]);
    git(dir, &["commit", "-q", "-m", name]);
}

fn pushed(dir: &Path) -> Result<(), String> {
    push(dir, &plan(dir).unwrap(), Duration::from_secs(20)).map_err(|e| e.to_string())
}

fn on_server(bare: &Path) -> bool {
    Command::new("git")
        .arg("-C")
        .arg(bare)
        .args(["rev-parse", "-q", "--verify", "refs/heads/main"])
        .output()
        .unwrap()
        .status
        .success()
}

#[test]
fn commits_that_hold_lfs_pointers_are_not_pushed_without_their_files() {
    let (_w, _b, w, b) = with_origin();
    commit(&w, "big.bin", POINTER);
    // Removed again, but the commit that added it still goes to the server.
    git(&w, &["rm", "-q", "big.bin"]);
    git(&w, &["commit", "-q", "-m", "gone"]);
    let said = pushed(&w).unwrap_err();
    assert!(said.contains("Git LFS"), "{said}");
    assert!(said.contains("git push -u origin main"), "{said}");
    assert!(!on_server(&b));
}

#[test]
fn pointers_the_server_already_has_do_not_block_a_push() {
    let (_w, _b, w, b) = with_origin();
    commit(&w, "big.bin", POINTER);
    // As a push from a terminal would leave it.
    git(&w, &["push", "-q", "origin", "main"]);
    commit(
        &w,
        "notes.txt",
        "about version https://git-lfs.github.com/spec/v1\n",
    );
    pushed(&w).unwrap();
    assert!(on_server(&b));
}
