use super::super::git_exec::test_support::{git as setup, repo};
use super::super::pr_target::Repo;
use super::*;
use std::fs;
use std::os::unix::fs::PermissionsExt as _;

const SHORT: Duration = Duration::from_millis(400);

/// A `gh` stand-in: `script` is the shell body; `$LOG` is a folder it can write to.
struct Fake {
    dir: tempfile::TempDir,
}

impl Fake {
    fn new(script: &str) -> Self {
        let dir = tempfile::tempdir().unwrap();
        let log = dir.path().canonicalize().unwrap();
        let program = log.join("gh");
        fs::write(
            &program,
            format!("#!/bin/sh\nLOG='{}'\n{script}\n", log.display()),
        )
        .unwrap();
        fs::set_permissions(&program, fs::Permissions::from_mode(0o755)).unwrap();
        Self { dir }
    }
    fn gh(&self, timeout: Duration) -> Gh {
        Gh::at(self.dir.path().canonicalize().unwrap().join("gh"), timeout)
    }
    fn read(&self, name: &str) -> String {
        fs::read_to_string(self.dir.path().join(name)).unwrap_or_default()
    }
}

fn folder() -> tempfile::TempDir {
    tempfile::tempdir().unwrap()
}

/// A folder on a branch of its own, with an `origin` on GitHub.
fn cloned() -> tempfile::TempDir {
    let d = repo();
    setup(
        d.path(),
        &["remote", "add", "origin", "https://github.com/o/r.git"],
    );
    setup(d.path(), &["switch", "-q", "-c", "topic"]);
    d
}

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

/// Answers the question about the repository itself, for the status tests.
const REPO_VIEW: &str = r#"
[ "$1" = repo ] && { echo '{"nameWithOwner":"o/r","isFork":false,"parent":null,"defaultBranchRef":{"name":"main"}}'; exit 0; }
"#;

const RECORD: &str = r#"
printf '%s\n' "$@" > "$LOG/argv"
cat > "$LOG/stdin"
pwd > "$LOG/cwd"
echo "https://github.com/o/r/pull/7"
"#;

#[test]
fn the_cli_is_found_in_the_first_folder_that_has_it() {
    let a = folder();
    let b = folder();
    fs::write(b.path().join("gh"), "x").unwrap();
    let dirs = [
        a.path().to_path_buf(),
        b.path().to_path_buf(),
        PathBuf::from("/nonexistent"),
    ];
    assert_eq!(find_in(&dirs), Some(b.path().join("gh")));
    assert_eq!(find_in(&dirs[..1]), None);
}

#[test]
fn only_github_dot_com_over_https_may_be_opened() {
    for ok in ["https://github.com/o/r/pull/12", "https://github.com/o/r"] {
        assert!(is_github_url(ok), "{ok}");
    }
    for bad in [
        "http://github.com/o/r",
        "https://github.com.evil.example/o/r",
        "https://evil.example/github.com/o/r",
        "https://user@github.com/o/r",
        "https://github.com:8443/o/r",
        "https://github.com@evil.example/o/r",
        "javascript:alert(1)",
        "file:///etc/passwd",
        "https://github.com",
        "",
        "https://github.com/o/r\nx",
    ] {
        assert!(!is_github_url(bad), "{bad:?}");
    }
}

#[test]
fn the_body_goes_on_stdin_and_the_title_is_one_argument_never_a_flag() {
    let fake = Fake::new(RECORD);
    let d = folder();
    let title = "--web $(touch pwned) `id` ; --draft";
    let body = "--body-file /etc/passwd\n$(touch pwned2)\n--draft";
    let made = fake
        .gh(GH_TIMEOUT)
        .create_pr(d.path(), &target(), title, body)
        .unwrap();
    assert_eq!(made.url.as_deref(), Some("https://github.com/o/r/pull/7"));
    let argv: Vec<String> = fake.read("argv").lines().map(String::from).collect();
    let fixed = [
        "pr",
        "create",
        "--repo",
        "github.com/o/r",
        "--base",
        "main",
        "--head",
        "topic",
    ];
    assert_eq!(argv[..8], fixed);
    assert_eq!(argv[8..], ["--title", title, "--body-file", "-"]);
    assert_eq!(fake.read("stdin"), body);
    assert!(!d.path().join("pwned").exists() && !d.path().join("pwned2").exists());
    assert_eq!(
        PathBuf::from(fake.read("cwd").trim())
            .canonicalize()
            .unwrap(),
        d.path().canonicalize().unwrap()
    );
}

#[test]
fn a_blank_title_and_body_let_gh_fill_them_from_the_commits() {
    let fake = Fake::new(RECORD);
    fake.gh(GH_TIMEOUT)
        .create_pr(folder().path(), &target(), "  ", "")
        .unwrap();
    let argv: Vec<String> = fake.read("argv").lines().map(String::from).collect();
    assert_eq!(argv[..2], ["pr", "create"]);
    assert_eq!(argv.last().unwrap(), "--fill");
}

#[test]
fn a_title_or_body_that_is_not_text_is_refused_before_gh_runs() {
    let fake = Fake::new(RECORD);
    let gh = fake.gh(GH_TIMEOUT);
    let d = folder();
    for (t, b) in [("a\nb", "x"), ("a\0b", "x"), ("t", "a\0b")] {
        assert!(
            matches!(
                gh.create_pr(d.path(), &target(), t, b),
                Err(AppError::Denied(_))
            ),
            "{t:?}"
        );
    }
    assert!(
        gh.create_pr(d.path(), &target(), &"x".repeat(300), "")
            .is_err()
    );
    assert!(
        gh.create_pr(d.path(), &target(), "t", &"x".repeat(70_000))
            .is_err()
    );
    assert_eq!(fake.read("argv"), "", "gh never ran");
}

#[test]
fn a_missing_gh_says_how_to_get_it() {
    let gh = Gh::at(PathBuf::from("/nonexistent/gh"), SHORT);
    let d = folder();
    for result in [
        gh.ready(d.path(), "github.com"),
        gh.create_pr(d.path(), &target(), "t", "b").map(drop),
    ] {
        assert!(
            matches!(result, Err(AppError::NotFound(m)) if m.contains("GitHub CLI") && m.contains("not installed"))
        );
    }
    assert_eq!(gh.pr_status(d.path()), None);
}

#[test]
fn a_gh_that_is_not_logged_in_says_to_log_in() {
    let fake =
        Fake::new("[ \"$1\" = auth ] && { echo 'You are not logged in' >&2; exit 1; }\nexit 0");
    let result = fake.gh(GH_TIMEOUT).ready(folder().path(), "github.com");
    assert!(matches!(result, Err(AppError::Denied(m)) if m.contains("gh auth login")));
    let ok = Fake::new("exit 0");
    assert!(
        ok.gh(GH_TIMEOUT)
            .ready(folder().path(), "github.com")
            .is_ok()
    );
}

#[test]
fn gh_failures_carry_its_own_message_and_a_hang_is_stopped() {
    let fails = Fake::new("echo 'a pull request already exists' >&2\nexit 1");
    let result = fails
        .gh(GH_TIMEOUT)
        .create_pr(folder().path(), &target(), "t", "b");
    assert!(matches!(result, Err(AppError::Workspace(m)) if m.contains("already exists")));
    let hangs = Fake::new("exec sleep 5");
    let started = std::time::Instant::now();
    let result = hangs
        .gh(SHORT)
        .create_pr(folder().path(), &target(), "t", "b");
    assert!(matches!(result, Err(AppError::Workspace(m)) if m.contains("took too long")));
    assert!(started.elapsed() < Duration::from_secs(4));
}

#[test]
fn an_address_that_is_not_github_is_not_passed_on() {
    let fake = Fake::new("echo 'https://evil.example/pull/1'");
    let made = fake
        .gh(GH_TIMEOUT)
        .create_pr(folder().path(), &target(), "t", "b")
        .unwrap();
    assert_eq!(made.url, None);
}

fn status_json(json: &str) -> Option<PrStatus> {
    let fake = Fake::new(&format!("{REPO_VIEW}\nprintf '%s' '{json}'"));
    fake.gh(GH_TIMEOUT).pr_status(cloned().path())
}

#[test]
fn the_chip_reads_state_url_and_a_summary_of_the_checks() {
    let url = r#""url":"https://github.com/o/r/pull/7""#;
    let pass = status_json(&format!(
        r#"{{"state":"OPEN",{url},"statusCheckRollup":[{{"status":"COMPLETED","conclusion":"SUCCESS"}},{{"status":"COMPLETED","conclusion":"SKIPPED"}},{{"state":"SUCCESS"}}]}}"#
    ))
    .unwrap();
    assert_eq!(
        (pass.state.as_str(), pass.checks),
        ("OPEN", Checks::Passing)
    );
    let fail = status_json(&format!(
        r#"{{"state":"OPEN",{url},"statusCheckRollup":[{{"status":"COMPLETED","conclusion":"SUCCESS"}},{{"status":"COMPLETED","conclusion":"FAILURE"}},{{"status":"IN_PROGRESS","conclusion":""}}]}}"#
    ))
    .unwrap();
    assert_eq!(fail.checks, Checks::Failing);
    let wait = status_json(&format!(
        r#"{{"state":"OPEN",{url},"statusCheckRollup":[{{"status":"QUEUED","conclusion":""}}]}}"#
    ))
    .unwrap();
    assert_eq!(wait.checks, Checks::Pending);
    let none = status_json(&format!(
        r#"{{"state":"MERGED",{url},"statusCheckRollup":[]}}"#
    ))
    .unwrap();
    assert_eq!((none.state.as_str(), none.checks), ("MERGED", Checks::None));
}

#[test]
fn no_pull_request_or_a_foreign_address_shows_no_chip() {
    let none = Fake::new("echo 'no pull requests found for branch' >&2\nexit 1");
    assert_eq!(none.gh(GH_TIMEOUT).pr_status(folder().path()), None);
    assert_eq!(
        status_json(r#"{"state":"OPEN","url":"https://evil.example/x","statusCheckRollup":[]}"#),
        None
    );
    assert_eq!(status_json("not json"), None);
}

#[test]
fn the_status_call_is_read_only_and_fixed() {
    let fake = Fake::new(&format!("{REPO_VIEW}\n{RECORD}\nexit 1"));
    let _ = fake.gh(GH_TIMEOUT).pr_status(cloned().path());
    let argv: Vec<String> = fake.read("argv").lines().map(String::from).collect();
    let fixed = ["pr", "view", "topic", "--repo", "github.com/o/r", "--json"];
    assert_eq!(argv[..6], fixed);
    assert_eq!(argv[6..], ["state,url,statusCheckRollup"]);
}
