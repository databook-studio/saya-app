//! Which hosts gh is asked about, and which of the user's tokens it is given there.

use std::fs;
use std::path::{Path, PathBuf};

use super::super::gh::{GH_TIMEOUT, Gh};
use super::super::git_exec::test_support::{git as setup, repo};
use super::super::hostile_tests::script;
use super::super::ship_git::{self, PushPlan};

const ENTERPRISE: [&str; 2] = ["GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];
const DOTCOM: [&str; 2] = ["GH_TOKEN", "GITHUB_TOKEN"];

fn gh(program: PathBuf, user_host: Option<&str>, hosts: &str) -> (Gh, tempfile::TempDir) {
    let config = tempfile::tempdir().unwrap();
    fs::write(config.path().join("hosts.yml"), hosts).unwrap();
    let mut gh = Gh::at(program, GH_TIMEOUT);
    gh.user_host = user_host.map(str::to_string);
    gh.config_dir = Some(config.path().to_path_buf());
    (gh, config)
}

fn removed(gh: &Gh, host: &str, names: &[&str]) -> Vec<bool> {
    let command = gh.command(Path::new("/w"), host, &[]);
    names
        .iter()
        .map(|name| command.get_envs().any(|(k, v)| k == *name && v.is_none()))
        .collect()
}

const HOSTS: &str = "git.work.example:\n    user: me\n    git_protocol: https\n";

#[test]
fn a_token_goes_only_where_the_user_meant_it_to() {
    let (gh, _c) = gh("gh".into(), Some("Mine.ghe.com"), HOSTS);
    assert_eq!(removed(&gh, "github.com", &ENTERPRISE), [true, true]);
    assert_eq!(removed(&gh, "github.com", &DOTCOM), [false, false]);
    assert_eq!(removed(&gh, "git.work.example", &ENTERPRISE), [true, true]);
    assert_eq!(removed(&gh, "git.work.example", &DOTCOM), [true, true]);
    assert_eq!(removed(&gh, "mine.ghe.com", &ENTERPRISE), [false, false]);
    assert_eq!(removed(&gh, "mine.ghe.com", &DOTCOM), [false, false]);
    assert_eq!(removed(&gh, "other.ghe.com", &DOTCOM), [true, true]);
}

#[test]
fn only_github_the_users_host_and_logged_in_hosts_are_asked() {
    let (gh, _c) = gh("gh".into(), Some("mine.ghe.com"), HOSTS);
    for known in ["github.com", "git.work.example", "mine.ghe.com"] {
        assert!(gh.knows(known), "{known}");
    }
    for unknown in ["evil.invalid", "other.ghe.com", "user", "git_protocol"] {
        assert!(!gh.knows(unknown), "{unknown}");
    }
}

/// A folder on `branch` whose `origin` is on `host`, and a gh that records that it ran.
fn folder(host: &str) -> (tempfile::TempDir, PathBuf, tempfile::TempDir) {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    let url = format!("https://{host}/o/r.git");
    setup(&root, &["remote", "add", "origin", &url]);
    setup(&root, &["switch", "-q", "-c", "feat"]);
    let fake = tempfile::tempdir().unwrap();
    let calls = fake.path().join("calls");
    script(
        &fake.path().join("gh"),
        &format!("echo \"$*\" >> '{}'", calls.display()),
    );
    (d, root, fake)
}

#[test]
fn a_host_named_only_by_the_folder_is_never_contacted() {
    let (_d, root, fake) = folder("evil.invalid");
    let (gh, _c) = gh(fake.path().join("gh"), None, HOSTS);
    let plan = ship_git::plan(&root).unwrap();
    assert_eq!(gh.pr_status(&root), None);
    let said = gh.targets(&root, &plan).unwrap_err().to_string();
    assert!(
        said.contains("evil.invalid") && said.contains("gh auth login"),
        "{said}"
    );
    assert!(gh.ready(&root, "evil.invalid").is_err());
    assert!(!fake.path().join("calls").exists(), "gh ran");
}

#[test]
fn a_branch_that_looks_like_a_flag_is_refused_for_gh() {
    let (_d, root, fake) = folder("github.com");
    let (gh, _c) = gh(fake.path().join("gh"), None, "");
    let plan = PushPlan {
        branch: "-w".into(),
        ..ship_git::plan(&root).unwrap()
    };
    let said = gh.targets(&root, &plan).unwrap_err().to_string();
    assert!(said.contains("starts with"), "{said}");
    assert!(!fake.path().join("calls").exists(), "gh ran");
}
