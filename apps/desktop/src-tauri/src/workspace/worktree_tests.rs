use super::super::git_exec::test_support::{git, out, repo};
use super::*;
use std::cell::Cell;
use std::fs;

struct Fixture {
    repo: tempfile::TempDir,
    data: tempfile::TempDir,
    records: Records,
    roots: Roots,
}

fn fixture() -> Fixture {
    let repo = repo();
    let data = tempfile::tempdir().unwrap();
    let records = Records::default();
    let roots = Roots::default();
    roots.grant(repo.path()).unwrap();
    Fixture {
        repo,
        data,
        records,
        roots,
    }
}

impl Fixture {
    fn root(&self) -> PathBuf {
        crate::os::canonical(self.repo.path()).unwrap()
    }
    fn make(&self, hint: &str) -> Created {
        create(
            self.data.path(),
            &self.root(),
            hint,
            &self.records,
            &self.roots,
        )
        .unwrap()
    }
}

#[test]
fn slugs_are_lowercase_ascii_words_or_chat() {
    assert_eq!(
        slug("Fix the Login bug, please now"),
        "fix-the-login-bug-please-now"
    );
    assert_eq!(slug("  "), "chat");
    assert_eq!(slug("--output=x; rm -rf /"), "output-x-rm-rf");
    assert_eq!(slug("日本語"), "chat");
    assert_eq!(slug("-x-"), "x");
    assert_eq!(slug("a\nb\tC_d"), "a-b-c-d");
    assert!(!slug("a-").ends_with('-'));
}

#[test]
fn slugs_stop_at_thirty_two_characters_without_a_trailing_dash() {
    assert_eq!(MAX_SLUG, 32);
    let long = slug(&"abcdefghij ".repeat(9));
    assert_eq!(long, "abcdefghij-abcdefghij-abcdefghij");
    let cut = slug(&format!("{} bbb", "a".repeat(31)));
    assert_eq!(cut, "a".repeat(31));
    assert!(slug(&"x".repeat(500)).len() <= MAX_SLUG);
}

#[test]
fn slugs_only_ever_hold_branch_safe_characters() {
    for hint in [
        "../../etc",
        "a..b",
        "x@{y}",
        "-h",
        "~^:?*[\\",
        "\u{0}ctl",
        "A.lock",
    ] {
        let s = slug(hint);
        assert!(!s.is_empty() && s.len() <= MAX_SLUG, "{hint:?} -> {s:?}");
        assert!(
            s.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-'),
            "{hint:?} -> {s:?}"
        );
        assert!(!s.starts_with('-') && !s.ends_with('-') && !s.contains("--"));
    }
}

#[test]
fn a_huge_hint_is_read_only_as_far_as_it_needs() {
    let hint = format!("{}{}", " ".repeat(10_000_000), "late words");
    let started = std::time::Instant::now();
    assert_eq!(slug(&hint), "chat");
    assert!(started.elapsed().as_millis() < 500);
}

#[test]
fn create_makes_a_branch_a_folder_a_record_and_a_workspace_root() {
    let f = fixture();
    let made = f.make("Fix the login");
    assert!(
        made.branch.starts_with("saya/fix-the-login-")
            && made.branch.len() == "saya/fix-the-login-".len() + 4
    );
    let dir = PathBuf::from(&made.path);
    assert!(
        dir.is_dir()
            && dir.starts_with(
                crate::os::canonical(f.data.path())
                    .unwrap()
                    .join("worktrees")
            )
    );
    assert_eq!(
        out(&dir, &["rev-parse", "--abbrev-ref", "HEAD"]),
        made.branch
    );
    assert_eq!(f.records.all().len(), 1);
    assert!(f.roots.workspace(&made.path).is_ok());
    assert_eq!(out(&f.root(), &["status", "--porcelain"]), "");
}

#[test]
fn the_branch_and_folder_come_from_the_prompt_text() {
    let f = fixture();
    let made = f.make("Add a dark mode toggle to the settings page\nthanks");
    let leaf = made.branch.strip_prefix("saya/").unwrap();
    assert!(
        leaf.starts_with("add-a-dark-mode-toggle-to-the-se-"),
        "{leaf}"
    );
    assert_eq!(PathBuf::from(&made.path).file_name().unwrap(), leaf);
    let (slug_part, hex) = leaf.rsplit_once('-').unwrap();
    assert!(slug_part.len() <= MAX_SLUG);
    assert_eq!(hex.len(), 4);
    assert!(hex.bytes().all(|b| b.is_ascii_hexdigit()));
}

#[test]
fn two_worktrees_never_share_a_name() {
    let f = fixture();
    let (a, b) = (f.make(""), f.make(""));
    assert_ne!(a.path, b.path);
    assert_ne!(a.branch, b.branch);
}

#[test]
fn create_refuses_a_non_repo_a_subfolder_and_a_repo_without_commits() {
    let f = fixture();
    let plain = tempfile::tempdir().unwrap();
    let p = crate::os::canonical(plain.path()).unwrap();
    assert!(create(f.data.path(), &p, "x", &f.records, &f.roots).is_err());
    fs::create_dir(f.root().join("sub")).unwrap();
    let sub = f.root().join("sub");
    assert!(create(f.data.path(), &sub, "x", &f.records, &f.roots).is_err());
    let empty = tempfile::tempdir().unwrap();
    let e = crate::os::canonical(empty.path()).unwrap();
    git(&e, &["init", "-q", "-b", "main"]);
    assert!(create(f.data.path(), &e, "x", &f.records, &f.roots).is_err());
    assert!(f.records.all().is_empty());
    assert!(!f.data.path().join("worktrees").join("sub").exists());
}

#[test]
fn a_clean_worktree_is_removed_without_asking_and_its_branch_goes() {
    let f = fixture();
    let made = f.make("clean");
    let asked = Cell::new(false);
    let gone = remove(Path::new(&made.path), &f.records, |_| {
        asked.set(true);
        true
    })
    .unwrap();
    assert!(gone && !asked.get());
    assert!(!Path::new(&made.path).exists());
    assert_eq!(out(&f.root(), &["branch", "--list", &made.branch]), "");
    assert!(f.records.all().is_empty());
}

#[test]
fn a_dirty_worktree_needs_a_second_confirmation() {
    let f = fixture();
    let made = f.make("dirty");
    fs::write(Path::new(&made.path).join("wip.txt"), "unsaved\n").unwrap();
    let refused = remove(Path::new(&made.path), &f.records, |u| {
        assert_eq!(u.changed_files, 1);
        false
    })
    .unwrap();
    assert!(!refused);
    assert!(Path::new(&made.path).join("wip.txt").exists());
    assert_eq!(f.records.all().len(), 1);
    assert!(remove(Path::new(&made.path), &f.records, |_| true).unwrap());
    assert!(!Path::new(&made.path).exists());
}

#[test]
fn commits_found_on_no_other_branch_count_as_unsaved_too() {
    let f = fixture();
    let made = f.make("ahead");
    let wt = PathBuf::from(&made.path);
    fs::write(wt.join("c.txt"), "c\n").unwrap();
    git(&wt, &["add", "."]);
    git(&wt, &["commit", "-q", "-m", "work"]);
    let seen = Cell::new(0);
    assert!(
        !remove(&wt, &f.records, |u| {
            seen.set(u.unmerged_commits);
            false
        })
        .unwrap()
    );
    assert_eq!(seen.get(), 1);
    assert!(wt.exists());
}

#[test]
fn only_app_created_worktrees_and_branches_are_ever_removed() {
    let f = fixture();
    let mine = f.make("mine");
    // A worktree and a branch the user made themselves are untouched and refused.
    let other = f.data.path().join("theirs");
    git(
        &f.root(),
        &[
            "worktree",
            "add",
            "-q",
            "-b",
            "keep-me",
            other.to_str().unwrap(),
            "HEAD",
        ],
    );
    let other = crate::os::canonical(&other).unwrap();
    assert!(matches!(
        remove(&other, &f.records, |_| true),
        Err(AppError::Denied(_))
    ));
    assert!(other.exists());
    assert!(matches!(
        remove(&f.root(), &f.records, |_| true),
        Err(AppError::Denied(_))
    ));
    assert!(remove(Path::new(&mine.path), &f.records, |_| true).unwrap());
    assert!(!out(&f.root(), &["branch", "--list", "keep-me"]).is_empty());
}

#[test]
fn records_survive_a_restart_and_drop_folders_that_are_gone() {
    let f = fixture();
    let a = f.make("a");
    let b = f.make("b");
    let file = f.data.path().join("worktrees.json");
    let first = Records::default();
    first.attach(file.clone());
    for r in f.records.all() {
        assert!(first.add(r));
    }
    fs::remove_dir_all(&b.path).unwrap();
    let second = Records::default();
    second.attach(file);
    assert_eq!(second.all().len(), 1);
    assert_eq!(second.all()[0].path, a.path);
}

#[test]
fn the_record_book_is_bounded() {
    let records = Records::default();
    for i in 0..super::super::worktree_record::MAX_RECORDS {
        assert!(records.add(Record {
            path: format!("/p{i}"),
            branch: "saya/x".into(),
            repo: "/r".into()
        }));
    }
    assert!(!records.add(Record {
        path: "/more".into(),
        branch: "saya/x".into(),
        repo: "/r".into()
    }));
}

/// The identifier change moves the app's files, not its worktrees: one made before still
/// works, is still known as the app's own and can still be removed.
#[test]
fn a_worktree_made_before_the_move_still_works_after_it() {
    let f = fixture();
    f.records.attach(f.data.path().join("worktrees.json"));
    let made = f.make("before");
    let new = tempfile::tempdir().unwrap();
    let path = Path::new(&made.path);
    crate::appdata::migrate::migrate(f.data.path(), new.path()).unwrap();
    let records = Records::default();
    records.attach(new.path().join("worktrees.json"));
    let record = records.find(path).expect("the record came over");
    assert_eq!(unsaved(&record).unwrap().changed_files, 0);
    assert!(remove(path, &records, |_| false).unwrap());
}

#[test]
fn what_a_copy_holds_is_told_and_only_an_empty_handed_one_goes_unasked() {
    let f = fixture();
    let made = f.make("held");
    let path = PathBuf::from(&made.path);
    let none = Unsaved {
        changed_files: 0,
        unmerged_commits: 0,
        ignored: Vec::new(),
        ignored_more: 0,
    };
    assert_eq!(holds(&path, &f.records).unwrap(), none);
    // A commit left on a detached HEAD is on no branch at all.
    git(&path, &["checkout", "-q", "--detach"]);
    fs::write(path.join("c.txt"), "c\n").unwrap();
    git(&path, &["add", "."]);
    git(&path, &["commit", "-q", "-m", "work"]);
    assert_eq!(holds(&path, &f.records).unwrap().unmerged_commits, 1);
    assert!(!remove_clean(&path, &f.records).unwrap() && path.exists());
    git(&path, &["checkout", "-q", &made.branch]);
    fs::write(path.join("wip.txt"), "unsaved\n").unwrap();
    assert_eq!(holds(&path, &f.records).unwrap().changed_files, 1);
    assert!(!remove_clean(&path, &f.records).unwrap() && path.exists());
    fs::remove_file(path.join("wip.txt")).unwrap();
    assert!(remove_clean(&path, &f.records).unwrap() && !path.exists());
    assert!(holds(&path, &f.records).is_err());
}

#[test]
fn ignored_files_that_are_not_rebuilt_are_named() {
    let f = fixture();
    let made = f.make("ignored");
    let path = PathBuf::from(&made.path);
    fs::write(
        path.join(".gitignore"),
        "*.env\nnode_modules/\nweb/target/\ndata/\n*.log\n",
    )
    .unwrap();
    git(&path, &["add", "."]);
    git(&path, &["commit", "-q", "-m", "ignore"]);
    for dir in ["node_modules/x", "web/target", "data"] {
        fs::create_dir_all(path.join(dir)).unwrap();
        fs::write(path.join(dir).join("f"), "x").unwrap();
    }
    for name in ["secrets.env", "a.log", "b.log", "c.log"] {
        fs::write(path.join(name), "x").unwrap();
    }
    let held = holds(&path, &f.records).unwrap();
    assert_eq!(held.changed_files, 0);
    assert_eq!(held.ignored, ["a.log", "b.log", "c.log"]);
    assert_eq!(
        held.ignored_more, 2,
        "data/ and secrets.env; nothing that is rebuilt"
    );
    assert_eq!(
        ignored_text(&held),
        "Removing the copy also deletes files Git ignores in it: a.log, b.log, c.log and 2 more."
    );
}
