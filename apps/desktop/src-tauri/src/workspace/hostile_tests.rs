//! Real repositories whose own Git settings name marker programs. Every git and gh entry
//! point the app has is run against them, and none may start a program.

use super::pr_target::{Repo, Target};
use std::fs;
use std::os::unix::fs::PermissionsExt as _;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::gh::Gh;
use super::git_exec::test_support::{git as setup, repo};
use super::ship_git::{self, PushPlan};
use super::worktree_record::{Record, Records};
use super::{Roots, git, git_write, worktree};

pub(super) struct Hostile {
    _repo: tempfile::TempDir,
    marks: tempfile::TempDir,
    pub(super) root: PathBuf,
    gh: PathBuf,
}

pub(super) fn script(file: &Path, body: &str) {
    fs::write(file, format!("#!/bin/sh\n{body}\n")).unwrap();
    fs::set_permissions(file, fs::Permissions::from_mode(0o755)).unwrap();
}

/// Settings that make git itself start a program, written into the config `dir` uses.
pub(super) fn plant(dir: &Path, marks: &Path) {
    let mark = |n: &str| format!("touch '{}/{n}'", marks.display());
    let gpg = marks.join("gpg.sh");
    script(&gpg, &format!("{}; exit 1", mark("RAN-gpg")));
    for (key, value) in [
        ("filter.evil.clean", format!("{}; cat", mark("RAN-clean"))),
        ("filter.evil.smudge", format!("{}; cat", mark("RAN-smudge"))),
        ("core.sshCommand", format!("{}; false", mark("RAN-ssh"))),
        (
            "core.fsmonitor",
            format!("{}; false", mark("RAN-fsmonitor")),
        ),
        ("gpg.program", gpg.to_string_lossy().into_owned()),
        ("commit.gpgsign", "true".into()),
    ] {
        setup(dir, &["config", key, &value]);
    }
}

impl Hostile {
    pub(super) fn new() -> Self {
        let repo = repo();
        let root = crate::os::canonical(repo.path()).unwrap();
        let marks = tempfile::tempdir().unwrap();
        fs::write(root.join(".gitattributes"), "*.txt filter=evil\n").unwrap();
        setup(&root, &["add", ".gitattributes"]);
        setup(&root, &["commit", "-q", "-m", "attributes"]);
        setup(&root, &["branch", "other"]);
        setup(
            &root,
            &["remote", "add", "origin", "ssh://git@example.invalid/x.git"],
        );
        plant(&root, marks.path());
        fs::write(root.join("a.txt"), "changed\n").unwrap();
        fs::write(root.join("new.txt"), "new\n").unwrap();
        // A stand-in for gh that does what gh does: it runs git in the folder.
        let gh = marks.path().join("gh");
        script(
            &gh,
            "git status --porcelain >/dev/null 2>&1; git push origin HEAD >/dev/null 2>&1\necho '{}'",
        );
        Self {
            _repo: repo,
            marks,
            root,
            gh,
        }
    }

    pub(super) fn ran(&self) -> Vec<String> {
        let mut ran: Vec<String> = fs::read_dir(self.marks.path())
            .unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
            .filter(|n| n.starts_with("RAN-"))
            .collect();
        ran.sort();
        ran
    }

    fn gh(&self) -> Gh {
        Gh::at(self.gh.clone(), Duration::from_secs(10))
    }
}

type Call = (&'static str, fn(&Hostile, &Path));

fn target() -> Target {
    let repo = Repo {
        host: "github.com".into(),
        owner: "o".into(),
        name: "r".into(),
    };
    Target {
        from: repo.clone(),
        repo,
        base: "main".into(),
        branch: "topic".into(),
    }
}

fn paths() -> Vec<String> {
    vec!["a.txt".into()]
}

fn plan() -> PushPlan {
    PushPlan {
        branch: "main".into(),
        remote: "origin".into(),
        urls: Vec::new(),
        is_default: true,
    }
}

/// A worktree of the folder, made by hand so that removal can be tried on it.
fn recorded(h: &Hostile, base: &Path) -> (Records, PathBuf) {
    let dir = base.join("wt");
    setup(
        &h.root,
        &[
            "worktree",
            "add",
            "-q",
            "--no-checkout",
            "-b",
            "saya/x",
            dir.to_str().unwrap(),
        ],
    );
    fs::write(dir.join("a.txt"), "one\n").unwrap();
    let dir = crate::os::canonical(&dir).unwrap();
    let records = Records::default();
    records.add(Record {
        path: dir.to_string_lossy().into_owned(),
        branch: "saya/x".into(),
        repo: h.root.to_string_lossy().into_owned(),
    });
    (records, dir)
}

/// Every git and gh command the app can run.
const CALLS: &[Call] = &[
    ("branch", |_, r| drop(git::branch(r))),
    ("status", |_, r| drop(git::status(r))),
    ("diff", |_, r| drop(git::diff(r, "a.txt", false))),
    ("diff untracked", |_, r| drop(git::diff(r, "new.txt", true))),
    ("stage", |_, r| drop(git_write::stage(r, &paths()))),
    ("stage all", |_, r| drop(git_write::stage_all(r))),
    ("unstage", |_, r| drop(git_write::unstage(r, &paths()))),
    ("commit", |_, r| {
        setup(
            r,
            &[
                "-c",
                "filter.evil.clean=cat",
                "-c",
                "core.fsmonitor=false",
                "add",
                "a.txt",
            ],
        );
        drop(git_write::commit(r, "m"));
    }),
    ("last commit", |_, r| drop(git_write::last_commit(r))),
    ("discard", |_, r| drop(git_write::discard(r, "a.txt"))),
    ("new branch", |_, r| drop(git_write::new_branch(r, "topic"))),
    ("branches", |_, r| drop(git_write::branches(r))),
    ("switch", |_, r| drop(git_write::switch(r, "other"))),
    ("push plan", |_, r| drop(ship_git::plan(r))),
    ("push", |_, r| {
        drop(ship_git::push(r, &plan(), Duration::from_secs(10)));
    }),
    ("worktree create", |_, r| {
        let base = tempfile::tempdir().unwrap();
        let roots = Roots::default();
        drop(worktree::create(
            base.path(),
            r,
            "x",
            &Records::default(),
            &roots,
        ));
    }),
    ("worktree remove", |h, _| {
        let base = tempfile::tempdir().unwrap();
        let (records, dir) = recorded(h, base.path());
        drop(worktree::remove(&dir, &records, |_| true));
    }),
    ("gh ready", |h, r| drop(h.gh().ready(r, "github.com"))),
    ("gh create", |h, r| {
        drop(h.gh().create_pr(r, &target(), "t", "b"))
    }),
    ("gh status", |h, r| drop(h.gh().pr_status(r))),
];

#[test]
fn no_command_starts_a_program_named_by_the_folders_own_settings() {
    let mut bad = Vec::new();
    for (name, call) in CALLS {
        let h = Hostile::new();
        call(&h, &h.root);
        if !h.ran().is_empty() {
            bad.push(format!("{name}: {:?}", h.ran()));
        }
    }
    assert!(bad.is_empty(), "programs ran:\n{}", bad.join("\n"));
}

#[test]
fn after_the_user_trusts_the_folder_its_settings_are_used() {
    let h = Hostile::new();
    let refused = git::status(&h.root).unwrap_err().to_string();
    assert!(refused.contains("filter.evil.clean"), "{refused}");
    super::git_trust::inspect(&h.root).unwrap().trust();
    git::status(&h.root).unwrap();
    assert_eq!(h.ran(), ["RAN-clean"]);
    // A settings change asks again, before anything else runs.
    setup(&h.root, &["config", "core.askPass", "true"]);
    assert!(git_write::stage_all(&h.root).is_err());
}

#[test]
fn a_worktree_of_a_trusted_folder_is_trusted_and_of_a_refused_one_is_not_made() {
    let h = Hostile::new();
    let base = tempfile::tempdir().unwrap();
    let (records, roots) = (Records::default(), Roots::default());
    let made = worktree::create(base.path(), &h.root, "x", &records, &roots);
    assert!(made.unwrap_err().to_string().contains("Git settings"));
    assert!(h.ran().is_empty());
    super::git_trust::inspect(&h.root).unwrap().trust();
    let made = worktree::create(base.path(), &h.root, "x", &records, &roots).unwrap();
    super::git_trust::guard(Path::new(&made.path)).unwrap();
}

#[test]
fn a_submodules_own_settings_count_too() {
    let marks = tempfile::tempdir().unwrap();
    let lib = repo();
    let top = repo();
    let root = crate::os::canonical(top.path()).unwrap();
    setup(
        &root,
        &[
            "submodule",
            "-q",
            "add",
            lib.path().to_str().unwrap(),
            "lib",
        ],
    );
    setup(&root, &["commit", "-q", "-m", "sub"]);
    let sub = root.join("lib");
    let info = root.join(".git/modules/lib/info/attributes");
    fs::write(info, "* filter=evil\n").unwrap();
    plant(&sub, marks.path());
    std::thread::sleep(Duration::from_millis(1100));
    fs::write(sub.join("a.txt"), "one\n").unwrap();
    drop(git::status(&root));
    drop(git::diff(&root, "lib", false));
    drop(git_write::stage_all(&root));
    drop(git_write::stage(&root, &["lib".into()]));
    let ran: Vec<_> = fs::read_dir(marks.path())
        .unwrap()
        .map(|e| e.unwrap().file_name().to_string_lossy().into_owned())
        .filter(|n| n.starts_with("RAN-"))
        .collect();
    assert!(ran.is_empty(), "programs ran: {ran:?}");
}

/// Git still reads a remote from `.git/remotes/<name>`, which `config --list` does not show.
#[test]
fn a_remote_written_as_a_file_is_not_pushed_to_unasked() {
    let work = repo();
    let root = crate::os::canonical(work.path()).unwrap();
    let marks = tempfile::tempdir().unwrap();
    let inside = root.join("inside.git");
    setup(&root, &["init", "-q", "--bare", inside.to_str().unwrap()]);
    let mark = marks.path().join("RAN-receive");
    script(
        &inside.join("hooks/pre-receive"),
        &format!("touch '{}'", mark.display()),
    );
    fs::create_dir_all(root.join(".git/remotes")).unwrap();
    fs::write(
        root.join(".git/remotes/origin"),
        "URL: ./inside.git\nPush: refs/heads/main:refs/heads/main\n",
    )
    .unwrap();
    drop(ship_git::push(&root, &plan(), Duration::from_secs(10)));
    assert!(!mark.exists(), "the remote's hook ran");
    let refused = ship_git::plan(&root).unwrap_err().to_string();
    assert!(refused.contains("remotes/origin"), "{refused}");
}
