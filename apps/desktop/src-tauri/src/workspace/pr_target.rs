//! Which repository a pull request goes to.

use std::path::Path;
use std::time::Duration;

use super::gh::Gh;
use super::git_exec::run_command;
use super::ship_git::PushPlan;
use crate::error::AppError;

const MAX_NAME: usize = 100;
const SSH_TIMEOUT: Duration = Duration::from_secs(5);

fn denied(what: &str) -> AppError {
    AppError::Denied(what.trim().to_string())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Repo {
    pub host: String,
    pub owner: String,
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Target {
    pub repo: Repo,
    pub base: String,
    pub from: Repo,
    pub branch: String,
}

/// Names as GitHub allows them: nothing that could be read as a flag or a path.
fn name_ok(name: &str) -> bool {
    !(name.is_empty() || name == "." || name == ".." || name.starts_with('-'))
        && name.len() <= MAX_NAME
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
}

/// The repository an address names; None for anything that is not `host/owner/name`.
/// `alias` turns an SSH host name from the user's own SSH settings into the real one.
pub fn parse(url: &str, alias: &dyn Fn(&str) -> Option<String>) -> Option<Repo> {
    let (ssh, host, path) = match url.split_once("://") {
        Some((scheme, rest)) => {
            let (authority, path) = rest.split_once('/')?;
            let host = authority.rsplit_once('@').map_or(authority, |(_, h)| h);
            let host = host.split_once(':').map_or(host, |(h, _)| h);
            match scheme {
                "https" | "http" | "git" => (false, host, path),
                "ssh" => (true, host, path),
                _ => return None,
            }
        }
        None => {
            let (before, path) = url.split_once(':')?;
            let host = before.rsplit_once('@').map_or(before, |(_, h)| h);
            (true, host, path)
        }
    };
    if host.len() < 2 || !name_ok(host) {
        return None;
    }
    let mut host = host.to_ascii_lowercase();
    if ssh {
        host = alias(&host).unwrap_or(host).to_ascii_lowercase();
        // GitHub's SSH over the HTTPS port.
        if host == "ssh.github.com" {
            host = "github.com".to_string();
        }
    }
    let path = path.trim_matches('/');
    let (owner, name) = path.strip_suffix(".git").unwrap_or(path).split_once('/')?;
    (name_ok(&host) && name_ok(owner) && name_ok(name)).then(|| Repo {
        host,
        owner: owner.to_string(),
        name: name.to_string(),
    })
}

/// The one repository `origin` is pushed to.
pub fn origin_repo(
    urls: &[String],
    alias: &dyn Fn(&str) -> Option<String>,
) -> Result<Repo, AppError> {
    let mut found: Option<Repo> = None;
    for url in urls {
        let repo = parse(url, alias).ok_or_else(|| {
            denied("origin is not a GitHub repository, so there is nowhere to open a pull request.")
        })?;
        if found.as_ref().is_some_and(|first| !first.same(&repo)) {
            return Err(denied(
                "origin pushes to more than one repository, so it is unclear which one the pull \
                 request would be from.",
            ));
        }
        found = Some(repo);
    }
    found.ok_or_else(|| denied("This folder has no remote named origin."))
}

/// The host name SSH would connect to, from the user's own SSH settings, as gh reads them.
pub(super) fn ssh_alias(host: &str) -> Option<String> {
    let mut command = crate::os::command("ssh");
    command.args(["-G", "--", host]);
    let done = run_command(command, None, SSH_TIMEOUT).ok()?;
    done.out
        .lines()
        .find_map(|line| line.strip_prefix("hostname "))
        .map(str::to_string)
}

fn base_ok(branch: &str) -> bool {
    !(branch.is_empty() || branch.starts_with('-') || branch.chars().any(char::is_control))
}

impl Repo {
    /// `host/owner/name`, as gh's `--repo` takes it.
    pub fn full(&self) -> String {
        format!("{}/{}/{}", self.host, self.owner, self.name)
    }

    /// `owner/name`.
    pub fn short(&self) -> String {
        format!("{}/{}", self.owner, self.name)
    }

    fn same(&self, other: &Repo) -> bool {
        self.full().eq_ignore_ascii_case(&other.full())
    }
}

impl Target {
    /// The branch as gh's `--head` takes it: with its owner when it is in another repository.
    pub fn head(&self) -> String {
        if self.repo.same(&self.from) {
            self.branch.clone()
        } else {
            format!("{}:{}", self.from.owner, self.branch)
        }
    }
}

struct Facts {
    repo: Repo,
    base: String,
    parent: Option<Repo>,
}

impl Gh {
    /// What GitHub says about one repository, named in full so nothing else can choose it.
    fn facts(&self, root: &Path, asked: &Repo) -> Result<Facts, AppError> {
        let full = asked.full();
        let fields = "nameWithOwner,isFork,parent,defaultBranchRef";
        let done = self.run(
            root,
            &asked.host,
            &["repo", "view", &full, "--json", fields],
            None,
        )?;
        let unknown = || {
            denied(&format!(
                "GitHub could not be asked about {}. {}",
                asked.short(),
                done.err
            ))
        };
        let json: serde_json::Value = serde_json::from_str(&done.out).map_err(|_| unknown())?;
        let repo = |owner: &str, name: &str| {
            (name_ok(owner) && name_ok(name)).then(|| Repo {
                host: asked.host.clone(),
                owner: owner.to_string(),
                name: name.to_string(),
            })
        };
        // GitHub's own name for it: it differs after a rename.
        let found = json["nameWithOwner"]
            .as_str()
            .and_then(|n| n.split_once('/'))
            .and_then(|(owner, name)| repo(owner, name));
        let base = json["defaultBranchRef"]["name"]
            .as_str()
            .filter(|b| base_ok(b));
        let parent = &json["parent"];
        let parent = repo(
            parent["owner"]["login"].as_str().unwrap_or(""),
            parent["name"].as_str().unwrap_or(""),
        );
        match (found, base, json["isFork"].as_bool()) {
            (Some(repo), Some(base), Some(false)) => Ok(Facts {
                repo,
                base: base.to_string(),
                parent: None,
            }),
            // A fork whose parent cannot be named leaves the target unclear.
            (Some(repo), Some(base), Some(true)) if parent.is_some() => Ok(Facts {
                repo,
                base: base.to_string(),
                parent,
            }),
            _ => Err(unknown()),
        }
    }

    /// Where a pull request for `plan`'s branch could go: `origin` itself, and before it the
    /// repository it was forked from.
    pub fn targets(&self, root: &Path, plan: &PushPlan) -> Result<Vec<Target>, AppError> {
        // gh would read such a name as one of its options.
        if plan.branch.starts_with('-') {
            return Err(denied(
                "The branch name starts with \"-\". Rename the branch first.",
            ));
        }
        let origin = origin_repo(&plan.urls, &ssh_alias)?;
        let own = self.facts(root, &origin)?;
        let target = |repo: Repo, base: String| Target {
            repo,
            base,
            from: own.repo.clone(),
            branch: plan.branch.clone(),
        };
        let mut all = Vec::new();
        if let Some(parent) = &own.parent {
            let parent = self.facts(root, parent)?;
            all.push(target(parent.repo, parent.base));
        }
        all.push(target(own.repo.clone(), own.base.clone()));
        Ok(all)
    }
}

#[cfg(all(test, unix))]
#[path = "pr_target_tests.rs"]
mod tests;
