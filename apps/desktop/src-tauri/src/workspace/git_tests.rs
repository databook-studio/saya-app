use super::*;
use std::fs;
use std::process::Command;

fn run(dir: &Path, args: &[&str]) {
    let ok = Command::new("git")
        .args([
            "-c",
            "user.name=t",
            "-c",
            "user.email=t@example.com",
            "-c",
            "commit.gpgsign=false",
        ])
        .arg("-C")
        .arg(dir)
        .args(args)
        .stdout(Stdio::null())
        .status()
        .unwrap()
        .success();
    assert!(ok, "git {args:?}");
}

fn repo() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    let p = d.path();
    run(p, &["init", "-q", "-b", "main"]);
    fs::write(p.join("a.txt"), "one\ntwo\n").unwrap();
    fs::write(p.join("gone.txt"), "x\n").unwrap();
    fs::write(p.join("sp ace.txt"), "s\n").unwrap();
    run(p, &["add", "."]);
    run(p, &["commit", "-q", "-m", "init"]);
    d
}

#[test]
fn branch_and_detached_head() {
    let d = repo();
    assert_eq!(branch(d.path()).as_deref(), Some("main"));
    run(d.path(), &["checkout", "-q", "--detach"]);
    assert!(branch(d.path()).is_some_and(|b| b != "HEAD" && !b.is_empty()));
    assert_eq!(branch(tempfile::tempdir().unwrap().path()), None);
}

#[test]
fn status_lists_changes_with_counts() {
    let d = repo();
    let p = d.path();
    fs::write(p.join("a.txt"), "one\nTWO\nthree\n").unwrap();
    fs::remove_file(p.join("gone.txt")).unwrap();
    fs::write(p.join("sp ace.txt"), "s\nt\n").unwrap();
    fs::write(p.join("new.txt"), "n\n").unwrap();
    let s = status(p).unwrap();
    let by = |n: &str| s.changes.iter().find(|c| c.path == n).unwrap();
    assert_eq!(
        (
            by("a.txt").status.as_str(),
            by("a.txt").added,
            by("a.txt").removed
        ),
        ("M", Some(2), Some(1))
    );
    assert_eq!(
        (by("gone.txt").status.as_str(), by("gone.txt").removed),
        ("D", Some(1))
    );
    assert_eq!(by("sp ace.txt").added, Some(1));
    assert_eq!(
        (by("new.txt").status.as_str(), by("new.txt").added),
        ("U", None)
    );
    assert!(!s.truncated);
}

#[test]
fn status_is_capped_at_200_files() {
    let d = repo();
    for i in 0..(MAX_FILES + 5) {
        fs::write(d.path().join(format!("n{i}.txt")), "x").unwrap();
    }
    let s = status(d.path()).unwrap();
    assert_eq!(s.changes.len(), MAX_FILES);
    assert!(s.truncated);
}

#[test]
fn status_outside_a_repository_is_an_error() {
    assert!(status(tempfile::tempdir().unwrap().path()).is_err());
}

#[test]
fn diff_for_tracked_deleted_and_untracked_files() {
    let d = repo();
    let p = d.path();
    fs::write(p.join("a.txt"), "one\nTWO\n").unwrap();
    fs::remove_file(p.join("gone.txt")).unwrap();
    fs::write(p.join("new.txt"), "n\n").unwrap();
    let tracked = diff(p, "a.txt", false).unwrap();
    assert!(tracked.text.contains("-two") && tracked.text.contains("+TWO"));
    assert!(diff(p, "gone.txt", false).unwrap().text.contains("-x"));
    let fresh = diff(p, "new.txt", true).unwrap();
    assert!(fresh.text.contains("+n"));
}

#[test]
fn diff_is_capped_and_refuses_flags_and_dotdot() {
    let d = repo();
    let p = d.path();
    fs::write(p.join("a.txt"), "z\n".repeat(MAX_DIFF_BYTES)).unwrap();
    let big = diff(p, "a.txt", false).unwrap();
    assert!(big.truncated && big.text.len() <= MAX_DIFF_BYTES);
    assert!(diff(p, "../a.txt", false).is_err());
    assert!(diff(p, "/etc/passwd", false).is_err());
    assert!(diff(p, "", false).is_err());
    assert!(diff(p, ":(top)a.txt", false).is_err());
    // A name that looks like a flag is still just a pathspec after `--`.
    fs::write(p.join("--output=x"), "q\n").unwrap();
    assert!(diff(p, "--output=x", true).is_ok());
    assert!(!p.join("x").exists());
}

#[test]
fn parses_porcelain_z_records() {
    let c = parse_status(" M a b.txt\0?? n.txt\0UU c.txt\0A  d.txt\0 D e.txt\0");
    let got: Vec<_> = c
        .iter()
        .map(|c| (c.path.as_str(), c.status.as_str()))
        .collect();
    assert_eq!(
        got,
        [
            ("a b.txt", "M"),
            ("n.txt", "U"),
            ("c.txt", "C"),
            ("d.txt", "A"),
            ("e.txt", "D")
        ]
    );
}

#[test]
fn status_reports_what_is_staged_and_what_is_not() {
    let c = parse_status("M  a.txt\0MM b.txt\0 M c.txt\0?? d.txt\0UU e.txt\0A  f.txt\0 D g.txt\0");
    let flags: Vec<_> = c.iter().map(|c| (c.staged, c.unstaged)).collect();
    assert_eq!(
        flags,
        [
            (true, false),
            (true, true),
            (false, true),
            (false, true),
            (false, true),
            (true, false),
            (false, true)
        ]
    );
}

#[cfg(unix)]
#[test]
fn a_git_that_hangs_is_killed_at_the_timeout() {
    use std::os::unix::fs::PermissionsExt as _;
    let bin = tempfile::tempdir().unwrap();
    let fake = bin.path().join("git");
    fs::write(&fake, "#!/bin/sh\nexec sleep 30\n").unwrap();
    fs::set_permissions(&fake, fs::Permissions::from_mode(0o755)).unwrap();
    let dir = tempfile::tempdir().unwrap();
    let started = std::time::Instant::now();
    let out = run_git(
        &fake,
        dir.path(),
        &["status"],
        1024,
        Duration::from_millis(300),
    );
    assert!(out.is_none());
    assert!(started.elapsed() < Duration::from_secs(10));
}

#[test]
fn a_missing_git_says_so_and_where_to_get_it() {
    let d = tempfile::tempdir().unwrap();
    let gone = d.path().join("no-git-here");
    let said = |e: AppError| e.to_string();
    assert!(said(status_failure(&gone)).contains("https://git-scm.com"));
    assert_eq!(
        said(status_failure(Path::new("git"))),
        "not a git repository"
    );
    let write = super::super::git_exec::run(&gone, d.path(), &["status"], GIT_TIMEOUT);
    assert!(said(write.err().unwrap()).contains("https://git-scm.com"));
}
