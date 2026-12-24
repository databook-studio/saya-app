use std::fs;
use std::path::PathBuf;

use super::super::gh::{GH_TIMEOUT, Gh};
use super::super::git_exec::test_support::{git as setup, repo};
use super::super::hostile_tests::script;
use super::super::ship_git;
use super::*;

fn none(_: &str) -> Option<String> {
    None
}

fn named(host: &str, owner: &str, name: &str) -> Repo {
    Repo {
        host: host.into(),
        owner: owner.into(),
        name: name.into(),
    }
}

#[test]
fn an_address_names_its_host_owner_and_repository() {
    let github = named("github.com", "me", "site");
    for url in [
        "https://github.com/me/site.git",
        "https://github.com/me/site/",
        "https://tok@github.com/me/site",
        "ssh://git@github.com:22/me/site.git",
        "ssh://git@ssh.github.com:443/me/site.git",
        "git@github.com:me/site.git",
        "git://github.com/me/site",
    ] {
        assert_eq!(parse(url, &none), Some(github.clone()), "{url}");
    }
    assert_eq!(
        parse("https://git.example.org/me/.github", &none),
        Some(named("git.example.org", "me", ".github"))
    );
    let alias = |host: &str| (host == "work").then(|| "github.com".to_string());
    assert_eq!(parse("git@work:me/site.git", &alias), Some(github));
    for url in [
        "/srv/site.git",
        "../site",
        "file:///me/site",
        "https://github.com/site",
        "https://github.com/a/b/c",
        "https://github.com/me/..",
        "https://github.com/-me/site",
        "https://github.com/me/si te",
        "https://github.com/me/site?x=1",
    ] {
        assert_eq!(parse(url, &none), None, "{url}");
    }
}

#[test]
fn pushing_to_two_repositories_leaves_the_target_unclear() {
    let two = |a: &str, b: &str| origin_repo(&[a.into(), b.into()], &none);
    let same = two("https://github.com/me/site", "git@github.com:me/site.git");
    assert_eq!(same.unwrap(), named("github.com", "me", "site"));
    let error = two("https://github.com/me/site", "https://github.com/x/site");
    let said = error.unwrap_err().to_string();
    assert!(said.contains("more than one repository"), "{said}");
}

const FORK: &str = r#"{"nameWithOwner":"me/site","isFork":true,"parent":{"name":"site","owner":{"login":"up"}},"defaultBranchRef":{"name":"main"}}"#;
const PARENT: &str = r#"{"nameWithOwner":"up/site","isFork":false,"parent":null,"defaultBranchRef":{"name":"trunk"}}"#;
const OWN: &str =
    r#"{"nameWithOwner":"me/site","isFork":false,"parent":null,"defaultBranchRef":{"name":"dev"}}"#;

struct Folder {
    _repo: tempfile::TempDir,
    fake: tempfile::TempDir,
    root: PathBuf,
}

/// A folder on `topic` whose settings try to steer gh elsewhere, and a gh that records calls.
fn folder(me: &str, view: &str) -> Folder {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    for (key, value) in [
        ("remote.origin.url", "https://github.com/me/site.git"),
        ("remote.origin.gh-resolved", "someone/else"),
        ("remote.upstream.url", "https://github.com/someone/else.git"),
        ("remote.upstream.gh-resolved", "base"),
    ] {
        setup(&root, &["config", key, value]);
    }
    setup(&root, &["switch", "-q", "-c", "topic"]);
    let fake = tempfile::tempdir().unwrap();
    let log = fake.path().display().to_string();
    script(
        &fake.path().join("gh"),
        &format!(
            "echo \"$*\" >> '{log}/calls'\n\
             case \"$1 $2 $3\" in\n\
             'repo view github.com/me/site') echo '{me}';;\n\
             'repo view github.com/up/site') echo '{PARENT}';;\n\
             'pr view '*) {view};;\n\
             *) echo https://github.com/up/site/pull/1;;\nesac"
        ),
    );
    Folder {
        _repo: d,
        fake,
        root,
    }
}

impl Folder {
    fn gh(&self) -> Gh {
        Gh::at(self.fake.path().join("gh"), GH_TIMEOUT)
    }
    fn targets(&self) -> Vec<Target> {
        let plan = ship_git::plan(&self.root).unwrap();
        self.gh().targets(&self.root, &plan).unwrap()
    }
    fn calls(&self) -> String {
        fs::read_to_string(self.fake.path().join("calls")).unwrap_or_default()
    }
}

#[test]
fn a_repository_of_ones_own_is_the_one_target() {
    let f = folder(OWN, "exit 1");
    let targets = f.targets();
    let site = named("github.com", "me", "site");
    assert_eq!(
        targets,
        [Target {
            repo: site.clone(),
            base: "dev".into(),
            from: site,
            branch: "topic".into()
        }]
    );
    f.gh().create_pr(&f.root, &targets[0], "t", "b").unwrap();
    let calls = f.calls();
    let made =
        "pr create --repo github.com/me/site --base dev --head topic --title t --body-file -";
    assert!(calls.contains(made), "{calls}");
}

#[test]
fn a_fork_offers_its_parent_and_itself_and_gh_is_told_which() {
    let f = folder(FORK, "exit 1");
    let targets = f.targets();
    let names: Vec<String> = targets
        .iter()
        .map(|t| format!("{}/{} {}", t.repo.owner, t.repo.name, t.base))
        .collect();
    assert_eq!(names, ["up/site trunk", "me/site main"]);
    f.gh().create_pr(&f.root, &targets[0], "", "").unwrap();
    let calls = f.calls();
    let made = "pr create --repo github.com/up/site --base trunk --head me:topic --fill";
    assert!(calls.contains(made), "{calls}");
}

#[test]
fn the_chip_asks_about_the_same_repositories_and_no_others() {
    let f = folder(
        FORK,
        "case \"$5\" in github.com/me/site) \
         echo '{\"state\":\"open\",\"url\":\"https://github.com/me/site/pull/2\"}';; *) exit 1;; esac",
    );
    let status = f.gh().pr_status(&f.root).unwrap();
    assert_eq!(status.url, "https://github.com/me/site/pull/2");
    let calls = f.calls();
    for asked in [
        "pr view me:topic --repo github.com/up/site --json",
        "pr view topic --repo github.com/me/site --json",
    ] {
        assert!(calls.contains(asked), "{calls}");
    }
    assert!(!calls.contains("someone"), "{calls}");
}

#[test]
fn gh_is_not_steered_by_the_environment() {
    let command = Gh::at(PathBuf::from("gh"), GH_TIMEOUT).command(
        std::path::Path::new("/w"),
        "github.com",
        &[],
    );
    for name in ["GH_REPO", "GH_HOST"] {
        let removed = command.get_envs().any(|(k, v)| k == name && v.is_none());
        assert!(removed, "{name}");
    }
}
