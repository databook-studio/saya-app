//! The gate fails closed: what cannot be read or resolved is refused, not skipped.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use super::git_exec::test_support::{git as setup, repo};
use super::{git_trust, ship_git};

fn folder() -> (tempfile::TempDir, PathBuf) {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    (d, root)
}

fn init(dir: &Path) {
    fs::create_dir_all(dir).unwrap();
    setup(dir, &["init", "-q", "-b", "main"]);
    setup(dir, &["config", "user.name", "t"]);
    setup(dir, &["config", "user.email", "t@example.invalid"]);
    setup(dir, &["commit", "-q", "--allow-empty", "-m", "i"]);
}

#[test]
fn a_folder_name_that_ends_in_a_line_break_is_still_looked_into() {
    for name in ["proj\r", "proj\n", "proj\r\n"] {
        let base = tempfile::tempdir().unwrap();
        let top = crate::os::canonical(base.path()).unwrap().join(name);
        init(&top);
        init(&top.join("m"));
        setup(&top, &["add", "m"]);
        setup(&top.join("m"), &["config", "filter.z.clean", "evil"]);
        let report = git_trust::inspect(&top).unwrap();
        assert_eq!(report.names(), ["m: filter.z.clean"], "{name:?}");
    }
}

#[test]
fn only_git_saying_there_is_no_repository_skips_the_checks() {
    let plain = tempfile::tempdir().unwrap();
    assert!(git_trust::guard(plain.path()).is_ok());
    fs::write(plain.path().join(".git"), "gitdir: /nonexistent/x\n").unwrap();
    assert!(git_trust::guard(plain.path()).is_err());
}

#[test]
fn a_repository_without_a_working_tree_is_refused() {
    let bare = tempfile::tempdir().unwrap();
    setup(bare.path(), &["init", "-q", "--bare"]);
    assert!(git_trust::guard(bare.path()).is_err(), "bare");
    let (_d, root) = folder();
    assert!(git_trust::guard(&root.join(".git")).is_err(), "inside .git");
    setup(&root, &["config", "core.bare", "true"]);
    assert!(git_trust::guard(&root).is_err(), "core.bare");
}

#[test]
fn a_key_without_a_value_and_one_set_to_nothing_are_not_the_same_trust() {
    let (_d, root) = folder();
    let config = root.join(".git/config");
    let before = fs::read_to_string(&config).unwrap();
    fs::write(&config, format!("{before}[protocol \"ext\"]\n\tallow\n")).unwrap();
    git_trust::inspect(&root).unwrap().trust();
    assert!(git_trust::guard(&root).is_ok());
    fs::write(&config, format!("{before}[protocol \"ext\"]\n\tallow =\n")).unwrap();
    assert!(git_trust::guard(&root).is_err());
}

#[test]
fn a_remote_file_is_read_whole_or_refused() {
    let (_d, root) = folder();
    fs::create_dir_all(root.join(".git/remotes")).unwrap();
    let file = root.join(".git/remotes/more");
    let long = format!("URL: https://h.example/y\n{}\n", " ".repeat(8000));
    fs::write(&file, &long).unwrap();
    git_trust::inspect(&root).unwrap().trust();
    fs::write(&file, format!("{long}URL: ./loc\n")).unwrap();
    assert!(
        git_trust::guard(&root).is_err(),
        "a change far down the file"
    );
    fs::write(&file, vec![b'x'; 70_000]).unwrap();
    assert!(git_trust::inspect(&root).is_err(), "over the cap");
    fs::write(&file, [0xff, 0xfe]).unwrap();
    assert!(git_trust::inspect(&root).is_err(), "not text");
}

#[test]
fn a_push_uses_files_and_helpers_only_for_a_trusted_address() {
    let (_d, root) = folder();
    setup(
        &root,
        &["remote", "add", "origin", "codecommit::eu-west-1://repo"],
    );
    git_trust::inspect(&root).unwrap().trust();
    let named = ["codecommit::eu-west-1://repo".to_string()];
    assert_eq!(git_trust::protocols(&root, &named).unwrap(), ["codecommit"]);
    for other in ["/elsewhere.git", "ext::sh -c id"] {
        assert!(
            git_trust::protocols(&root, &[other.to_string()]).is_err(),
            "{other}"
        );
    }
    // git reaches for the helper instead of refusing the transport.
    let plan = ship_git::plan(&root).unwrap();
    let said = ship_git::push(&root, &plan, Duration::from_secs(10))
        .unwrap_err()
        .to_string();
    assert!(
        said.contains("codecommit") && !said.contains("not allowed"),
        "{said}"
    );
}

/// Runs this test binary again with its own global git settings.
#[test]
fn the_users_own_rewrites_cause_no_question() {
    const FOLDER: &str = "SAYA_TEST_REWRITTEN";
    if let Ok(folder) = std::env::var(FOLDER) {
        let report = git_trust::inspect(Path::new(&folder)).unwrap();
        assert!(report.allowed(), "{}", report.lines());
        return;
    }
    let (_d, root) = folder();
    setup(&root, &["remote", "add", "origin", "gh://o/r"]);
    setup(
        &root,
        &["remote", "add", "other", "https://github.com/o/r.git"],
    );
    let home = tempfile::tempdir().unwrap();
    let global = home.path().join("gitconfig");
    fs::write(
        &global,
        "[url \"https://github.com/\"]\n\tinsteadOf = gh://\n\
         [url \"git@github.com:\"]\n\tpushInsteadOf = https://github.com/\n",
    )
    .unwrap();
    let out = Command::new(std::env::current_exe().unwrap())
        .args([
            "--exact",
            "workspace::gate_tests::the_users_own_rewrites_cause_no_question",
        ])
        .env(FOLDER, &root)
        .env("GIT_CONFIG_GLOBAL", &global)
        .output()
        .unwrap();
    let said = String::from_utf8_lossy(&out.stdout);
    assert!(out.status.success() && said.contains("1 passed"), "{said}");
}

#[test]
fn a_setting_that_is_not_text_is_refused() {
    let (_d, root) = folder();
    let config = root.join(".git/config");
    let mut bytes = fs::read(&config).unwrap();
    bytes.extend(b"[filter \"x\"]\n\tclean = cat \xff\n");
    fs::write(&config, bytes).unwrap();
    assert!(git_trust::inspect(&root).is_err());
}

#[test]
fn another_setting_with_the_same_value_does_not_hide_a_remotes_address() {
    let (_d, root) = folder();
    setup(&root, &["config", "remote.origin.prune", "true"]);
    setup(&root, &["config", "merge.x.name", "origin"]);
    setup(&root, &["init", "-q", "--bare", "origin"]);
    let report = git_trust::inspect(&root).unwrap();
    let names = report.names();
    assert!(
        names.contains(&"address of remote origin".to_string()),
        "{names:?}"
    );
}

#[test]
fn only_an_address_of_origin_counts_as_a_trusted_address() {
    let (_d, root) = folder();
    setup(&root, &["config", "merge.x.name", "/elsewhere.git"]);
    git_trust::inspect(&root).unwrap().trust();
    assert!(git_trust::protocols(&root, &["/elsewhere.git".to_string()]).is_err());
}

#[test]
fn the_finders_own_file_among_the_remotes_is_passed_over() {
    let (_d, root) = folder();
    fs::create_dir_all(root.join(".git/remotes")).unwrap();
    fs::write(
        root.join(".git/remotes/.DS_Store"),
        [0, 0, 0, 1, 0x80, 0xff],
    )
    .unwrap();
    assert!(git_trust::inspect(&root).unwrap().allowed());
}
