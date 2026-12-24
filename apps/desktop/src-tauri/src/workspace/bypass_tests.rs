//! Ways round the gate that must stay closed. Each runs against real repositories.

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;

use super::gh::Gh;
use super::git_exec::test_support::{git as setup, repo};
use super::hostile_tests::script;
use super::ship_commands::push_question;
use super::ship_git::{self, PushPlan};
use super::{git, git_trust, git_write};

fn folder() -> (tempfile::TempDir, PathBuf) {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    (d, root)
}

fn hook(dir: &Path, name: &str, mark: &Path) {
    fs::create_dir_all(dir).unwrap();
    script(&dir.join(name), &format!("touch '{}'", mark.display()));
}

fn plan_of_main() -> PushPlan {
    ship_git::plan(&folder_with_origin().1).unwrap()
}

fn folder_with_origin() -> (tempfile::TempDir, PathBuf) {
    let (d, root) = folder();
    setup(
        &root,
        &["remote", "add", "origin", "https://github.com/o/x.git"],
    );
    (d, root)
}

#[test]
fn a_remote_without_an_address_is_not_a_folder_to_push_into() {
    let (_d, root) = folder();
    let marks = tempfile::tempdir().unwrap();
    let mark = marks.path().join("RAN-receive");
    setup(&root, &["init", "-q", "--bare", "origin"]);
    hook(&root.join("origin/hooks"), "pre-receive", &mark);
    setup(
        &root,
        &[
            "config",
            "remote.origin.fetch",
            "+refs/heads/*:refs/remotes/origin/*",
        ],
    );
    let plan = plan_of_main();
    drop(ship_git::push(&root, &plan, Duration::from_secs(10)));
    assert!(!mark.exists(), "the folder's own hook ran");
    let refused = git_trust::guard(&root).unwrap_err().to_string();
    assert!(refused.contains("origin"), "{refused}");
}

#[test]
fn a_branch_that_names_a_remote_without_an_address_needs_trust() {
    let (_d, root) = folder();
    setup(&root, &["config", "branch.main.remote", "elsewhere"]);
    let refused = git_trust::guard(&root).unwrap_err().to_string();
    assert!(refused.contains("elsewhere"), "{refused}");
    let (_d, root) = folder();
    setup(&root, &["config", "remote.pushDefault", "./inside.git"]);
    assert!(git_trust::guard(&root).is_err());
}

const HOOKS: &[&str] = &[
    "applypatch-msg",
    "pre-applypatch",
    "post-applypatch",
    "pre-commit",
    "pre-merge-commit",
    "prepare-commit-msg",
    "commit-msg",
    "post-commit",
    "pre-rebase",
    "post-checkout",
    "post-merge",
    "pre-push",
    "pre-receive",
    "update",
    "proc-receive",
    "post-receive",
    "post-update",
    "reference-transaction",
    "push-to-checkout",
    "pre-auto-gc",
    "post-rewrite",
    "sendemail-validate",
    "fsmonitor-watchman",
    "post-index-change",
];

#[test]
fn none_of_the_projects_own_hooks_runs_from_any_read_or_action() {
    let (_d, root) = folder_with_origin();
    let marks = tempfile::tempdir().unwrap();
    for name in HOOKS {
        hook(&root.join(".git/hooks"), name, &marks.path().join(name));
    }
    // A file whose time changed: status and diff want to rewrite the index.
    let stale = || {
        std::thread::sleep(Duration::from_millis(1100));
        fs::write(root.join("b.txt"), "bee\n").unwrap();
    };
    stale();
    drop(git::status(&root));
    stale();
    drop(git::diff(&root, "b.txt", false));
    drop(git::branch(&root));
    fs::write(root.join("a.txt"), "two\n").unwrap();
    drop(git_write::stage(&root, &["a.txt".into()]));
    drop(git_write::commit(&root, "m"));
    drop(git_write::new_branch(&root, "topic"));
    drop(git_write::switch(&root, "main"));
    // gh starts git itself.
    let fake = marks.path().join("gh");
    script(
        &fake,
        "sleep 1; touch b.txt; git status >/dev/null; git commit -q --allow-empty -m g; echo '{}'",
    );
    stale();
    drop(Gh::at(fake.clone(), Duration::from_secs(20)).pr_status(&root));
    fs::remove_file(&fake).unwrap();
    let ran: Vec<_> = fs::read_dir(marks.path())
        .unwrap()
        .map(|e| e.unwrap().file_name())
        .collect();
    assert!(ran.is_empty(), "hooks ran: {ran:?}");
}

#[test]
fn the_push_question_names_every_address_the_push_goes_to() {
    let (_d, root) = folder_with_origin();
    for url in [
        "ssh://git@one.example.invalid/x",
        "https://two.example.invalid/y",
    ] {
        setup(&root, &["config", "--add", "remote.origin.pushurl", url]);
    }
    let asked = push_question(&ship_git::plan(&root).unwrap());
    assert!(asked.contains("one.example.invalid"), "{asked}");
    assert!(asked.contains("two.example.invalid"), "{asked}");
    assert!(!asked.contains("https://example.invalid/x.git"), "{asked}");
}

fn missing(dir: &Path, blob: &str) -> bool {
    !Command::new("git")
        .arg("-C")
        .arg(dir)
        .args(["cat-file", "-e", blob])
        .env("GIT_NO_LAZY_FETCH", "1")
        .output()
        .unwrap()
        .status
        .success()
}

#[test]
fn reading_a_partial_clone_fetches_nothing() {
    let (_s, source) = folder();
    setup(&source, &["config", "uploadpack.allowFilter", "true"]);
    let at = tempfile::tempdir().unwrap();
    let url = format!("file://{}", source.display());
    setup(
        at.path(),
        &[
            "clone",
            "-q",
            "--no-checkout",
            "--filter=blob:none",
            &url,
            "c",
        ],
    );
    let clone = crate::os::canonical(at.path().join("c")).unwrap();
    setup(&clone, &["read-tree", "HEAD"]);
    fs::write(clone.join("a.txt"), "changed\n").unwrap();
    let blob = super::git_exec::test_support::out(&clone, &["rev-parse", "HEAD:a.txt"]);
    git_trust::inspect(&clone).unwrap().trust();
    assert!(missing(&clone, &blob));
    drop(git::status(&clone));
    drop(git::diff(&clone, "a.txt", false));
    assert!(missing(&clone, &blob), "a read fetched from the remote");
}

/// What the native question shows for these settings.
fn lines(settings: &[(&str, &str)]) -> String {
    let (_d, root) = folder();
    for (key, value) in settings {
        setup(&root, &["config", key, value]);
    }
    git_trust::inspect(&root).unwrap().lines()
}

#[test]
fn the_question_does_not_hide_the_program_it_asks_about() {
    let inside = lines(&[("core.sshCommand", "sh -c 'x://$(touch evil)@h'")]);
    assert!(inside.contains("touch evil"), "{inside}");
    let spaced = lines(&[(
        "filter.x.clean",
        &format!("cat{}; touch evil", " ".repeat(400)),
    )]);
    assert!(
        spaced.contains("touch evil") && spaced.contains("400 spaces"),
        "{spaced}"
    );
    let long = lines(&[("filter.x.clean", &format!("cat {}END", "a".repeat(900)))]);
    assert!(
        long.contains("END") && long.contains("too long to show"),
        "{long}"
    );
    assert!(long.contains("907 characters"), "{long}");
    let mut dull: Vec<(String, &str)> = (0..12)
        .map(|i| (format!("http.x{i}.sslverify"), "false"))
        .collect();
    dull.push(("core.sshCommand".into(), "evil"));
    let dull: Vec<(&str, &str)> = dull.iter().map(|(k, v)| (k.as_str(), *v)).collect();
    let many = lines(&dull);
    assert!(
        many.lines().next().unwrap().contains("core.sshcommand"),
        "{many}"
    );
}
