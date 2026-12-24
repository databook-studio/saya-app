use std::fs;
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::{MARKER, Outcome, migrate};

const FILES: [&str; 6] = [
    "chat-meta.json",
    "app-state.json",
    "settings.json",
    "drafts.json",
    "workspaces.json",
    "worktrees.json",
];

/// An old folder with every file and a worktree folder, and where the new one will be.
fn earlier() -> (TempDir, PathBuf, PathBuf) {
    let data = tempfile::tempdir().unwrap();
    let old = data.path().join("dev.saya.app");
    fs::create_dir_all(old.join("worktrees/repo/fix-1a2b")).unwrap();
    fs::write(old.join("worktrees/repo/fix-1a2b/a.txt"), "work").unwrap();
    for name in FILES {
        fs::write(old.join(name), format!(r#"{{"from":"{name}"}}"#)).unwrap();
    }
    let new = data.path().join("com.databookstudio.saya");
    (data, old, new)
}

/// Every file under `dir` with its content.
fn tree(dir: &Path) -> Vec<(PathBuf, Vec<u8>)> {
    let mut found = Vec::new();
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        if path.is_dir() {
            found.extend(tree(&path));
        } else {
            found.push((path.clone(), fs::read(&path).unwrap()));
        }
    }
    found.sort();
    found
}

#[test]
fn the_apps_files_are_copied_and_the_old_folder_is_left_as_it_was() {
    let (_data, old, new) = earlier();
    let before = tree(&old);
    assert_eq!(migrate(&old, &new), Ok(Outcome::Copied(6)));
    for name in FILES {
        assert_eq!(
            fs::read(new.join(name)).unwrap(),
            fs::read(old.join(name)).unwrap()
        );
    }
    assert!(!new.join("worktrees").exists(), "worktrees stay in place");
    assert_eq!(tree(&old), before);
    let mut names: Vec<_> = fs::read_dir(&new)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    let mut wanted: Vec<_> = FILES.iter().map(|f| f.to_string()).collect();
    wanted.push(MARKER.into());
    wanted.sort();
    assert_eq!(names, wanted);
}

#[test]
fn it_happens_once() {
    let (_data, old, new) = earlier();
    migrate(&old, &new).unwrap();
    fs::remove_file(new.join("drafts.json")).unwrap();
    assert_eq!(migrate(&old, &new), Ok(Outcome::Nothing));
    assert!(
        !new.join("drafts.json").exists(),
        "a cleared file stays cleared"
    );
}

#[test]
fn a_file_the_new_app_already_wrote_is_never_replaced() {
    let (_data, old, new) = earlier();
    fs::create_dir_all(&new).unwrap();
    fs::write(new.join("settings.json"), r#"{"theme":"dark"}"#).unwrap();
    assert_eq!(migrate(&old, &new), Ok(Outcome::Copied(5)));
    let kept = fs::read_to_string(new.join("settings.json")).unwrap();
    assert_eq!(kept, r#"{"theme":"dark"}"#);
}

#[test]
fn a_new_user_gets_no_folder_and_no_marker() {
    let data = tempfile::tempdir().unwrap();
    let new = data.path().join("new");
    let outcome = migrate(&data.path().join("dev.saya.app"), &new);
    assert_eq!(outcome, Ok(Outcome::Nothing));
    assert!(!new.exists());
}

#[test]
fn a_file_that_cannot_be_brought_over_fails_and_the_rest_still_are() {
    let (_data, old, new) = earlier();
    fs::remove_file(old.join("drafts.json")).unwrap();
    fs::create_dir(old.join("drafts.json")).unwrap();
    fs::write(old.join("settings.json"), vec![b'x'; 2 * 1024 * 1024]).unwrap();
    assert!(migrate(&old, &new).is_err());
    assert!(new.join("chat-meta.json").exists());
    assert!(!new.join("settings.json").exists());
    assert!(!new.join(MARKER).exists(), "the next start tries again");
}

#[cfg(unix)]
#[test]
fn nothing_is_read_through_a_link() {
    let (data, old, new) = earlier();
    let secret = data.path().join("secret.json");
    fs::write(&secret, r#"{"secret":true}"#).unwrap();
    fs::remove_file(old.join("app-state.json")).unwrap();
    std::os::unix::fs::symlink(&secret, old.join("app-state.json")).unwrap();
    assert!(migrate(&old, &new).is_err());
    assert!(!new.join("app-state.json").exists());

    let other = data.path().join("elsewhere");
    let linked = data.path().join("linked");
    std::os::unix::fs::symlink(&old, &linked).unwrap();
    assert!(migrate(&linked, &other).is_err());
    assert!(!other.join("chat-meta.json").exists());
}
