//! The GitHub CLI behind "Create PR" and the PR chip. A fixed argv, run in the folder, no
//! shell. The pull request's body travels on stdin and its title is its own argv element
//! after `--title`, so neither is ever read as an option. Nothing here sees a credential:
//! `gh` uses its own login.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;

use super::git_exec::{Run, run_command};
use super::pr_target::Target;
use super::ship_git;

use crate::error::AppError;

pub const GH_TIMEOUT: Duration = Duration::from_secs(60);

pub struct Gh {
    pub program: PathBuf,
    pub timeout: Duration,
    /// The user's own `GH_HOST`, read before it is taken from gh's environment.
    pub user_host: Option<String>,
    /// Where gh keeps the hosts it is logged in to.
    pub config_dir: Option<PathBuf>,
}

#[derive(Debug, Clone, Copy, Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Checks {
    None,
    Pending,
    Passing,
    Failing,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct PrStatus {
    /// OPEN, MERGED or CLOSED.
    pub state: String,
    pub url: String,
    pub checks: Checks,
}

#[derive(Debug, Serialize, PartialEq, Eq)]
pub struct Created {
    pub url: Option<String>,
}

const MAX_TITLE: usize = 256;
const MAX_BODY: usize = 60_000;
const PROGRAM: &str = "gh";
/// A desktop app starts with a short PATH, so the usual install places are searched too.
const EXTRA_DIRS: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];

pub fn find_in(dirs: &[PathBuf]) -> Option<PathBuf> {
    dirs.iter().map(|d| d.join(PROGRAM)).find(|p| p.is_file())
}

/// Only an https://github.com/ address (no user, no port, no whitespace) may be opened.
pub fn is_github_url(url: &str) -> bool {
    url.strip_prefix("https://github.com/").is_some_and(|rest| {
        !rest.is_empty()
            && !rest
                .chars()
                .any(|c| c.is_whitespace() || c.is_control() || c == '\\')
    })
}

fn not_installed() -> AppError {
    AppError::NotFound(
        "The GitHub CLI (gh) is not installed. Install it from https://cli.github.com, then try again."
            .into(),
    )
}

fn denied(what: &str) -> AppError {
    AppError::Denied(what.to_string())
}

fn summarise(rollup: &[serde_json::Value]) -> Checks {
    let text =
        |v: &serde_json::Value, key: &str| v[key].as_str().unwrap_or("").to_ascii_uppercase();
    let (mut failing, mut pending) = (false, false);
    for item in rollup {
        let (status, conclusion, state) = (
            text(item, "status"),
            text(item, "conclusion"),
            text(item, "state"),
        );
        failing |= matches!(
            conclusion.as_str(),
            "FAILURE" | "ERROR" | "TIMED_OUT" | "CANCELLED" | "ACTION_REQUIRED" | "STARTUP_FAILURE"
        ) || matches!(state.as_str(), "FAILURE" | "ERROR");
        pending |= (!status.is_empty() && status != "COMPLETED")
            || matches!(state.as_str(), "PENDING" | "EXPECTED");
    }
    match (rollup.is_empty(), failing, pending) {
        (true, ..) => Checks::None,
        (_, true, _) => Checks::Failing,
        (_, _, true) => Checks::Pending,
        _ => Checks::Passing,
    }
}

impl Gh {
    pub fn at(program: PathBuf, timeout: Duration) -> Self {
        Self {
            program,
            timeout,
            user_host: None,
            config_dir: None,
        }
    }

    /// `gh` from PATH or a usual install folder; a bare `gh` (which then fails clearly).
    pub fn locate() -> Self {
        let mut dirs: Vec<PathBuf> = std::env::var_os("PATH")
            .map(|p| std::env::split_paths(&p).collect())
            .unwrap_or_default();
        dirs.extend(EXTRA_DIRS.iter().map(PathBuf::from));
        let mut gh = Self::at(
            find_in(&dirs).unwrap_or_else(|| PathBuf::from(PROGRAM)),
            GH_TIMEOUT,
        );
        gh.user_host = std::env::var("GH_HOST").ok().filter(|h| !h.is_empty());
        gh.config_dir = super::gh_hosts::config_dir();
        gh
    }

    pub(super) fn command(&self, root: &Path, host: &str, args: &[&str]) -> std::process::Command {
        let mut command = crate::os::command(&self.program);
        command
            .args(args)
            .current_dir(root)
            .env("GH_PROMPT_DISABLED", "1")
            .env("GH_NO_UPDATE_NOTIFIER", "1")
            .env("GH_SPINNER_DISABLED", "1")
            .env("GH_PAGER", "cat")
            .env("NO_COLOR", "1")
            // Every call names its repository; these would choose another.
            .env_remove("GH_REPO")
            .env_remove("GH_HOST");
        self.keep_tokens_home(&mut command, host);
        // What the app's own git calls set, for the git that gh starts.
        super::git_command::for_child_git(&mut command);
        command
    }

    pub(super) fn run(
        &self,
        root: &Path,
        host: &str,
        args: &[&str],
        input: Option<Vec<u8>>,
    ) -> Result<Run, AppError> {
        // Every call that reaches a host passes here: the only hosts are ones the user chose.
        if !self.knows(host) {
            return Err(denied(&format!(
                "origin is on {host}, which gh is not logged in to. If you meant to use it, run \
                 `gh auth login --hostname {host}` in a terminal.",
                host = crate::shown::text(host, 100)
            )));
        }
        // gh runs git in the folder, so the folder passes the same gate as the app's own git.
        super::git_trust::guard(root)?;
        let command = self.command(root, host, args);
        run_command(command, input, self.timeout).map_err(|e| match e {
            AppError::NotFound(_) => not_installed(),
            other => other,
        })
    }

    /// gh is installed and logged in; otherwise the error says what to do.
    pub fn ready(&self, root: &Path, host: &str) -> Result<(), AppError> {
        let args = ["auth", "status", "--hostname", host];
        if self.run(root, host, &args, None)?.ok {
            return Ok(());
        }
        Err(denied(
            "gh is not logged in. Run `gh auth login` in a terminal, then try again.",
        ))
    }

    /// `gh pr create`: with a title, `--title <it> --body-file -` and the body on stdin; with
    /// neither, `--fill` (title and body from the commits).
    pub fn create_pr(
        &self,
        root: &Path,
        target: &Target,
        title: &str,
        body: &str,
    ) -> Result<Created, AppError> {
        let title = title.trim();
        if title.len() > MAX_TITLE || title.contains(['\n', '\r', '\0']) {
            return Err(denied("that title is not valid"));
        }
        if body.len() > MAX_BODY || body.contains('\0') {
            return Err(denied("that description is not valid"));
        }
        let (repo, head) = (target.repo.full(), target.head());
        let mut argv = vec![
            "pr",
            "create",
            "--repo",
            &repo,
            "--base",
            &target.base,
            "--head",
            &head,
        ];
        let done = if title.is_empty() && body.trim().is_empty() {
            argv.push("--fill");
            self.run(root, &target.repo.host, &argv, None)?
        } else {
            argv.extend(["--title", title, "--body-file", "-"]);
            self.run(
                root,
                &target.repo.host,
                &argv,
                Some(body.as_bytes().to_vec()),
            )?
        };
        if !done.ok {
            return Err(AppError::Workspace(match (done.code, done.err.as_str()) {
                (None, _) => "gh took too long and was stopped.".into(),
                (_, "") => "gh could not create the pull request.".into(),
                (_, message) => message.to_string(),
            }));
        }
        let url = done
            .out
            .lines()
            .rev()
            .map(str::trim)
            .find(|l| is_github_url(l));
        Ok(Created {
            url: url.map(String::from),
        })
    }

    /// The open, merged or closed pull request of the folder's branch; None for anything else
    /// (no pull request, no gh, not logged in, an address that is not GitHub's).
    pub fn pr_status(&self, root: &Path) -> Option<PrStatus> {
        let plan = ship_git::plan(root).ok()?;
        let targets = self.targets(root, &plan).ok()?;
        targets.iter().find_map(|target| self.view(root, target))
    }

    fn view(&self, root: &Path, target: &Target) -> Option<PrStatus> {
        let (repo, head) = (target.repo.full(), target.head());
        // gh would read such a branch name as a pull request's number or address.
        let number = head.trim_start_matches('#');
        if head.contains("://") || number.chars().all(|c| c.is_ascii_digit()) {
            return None;
        }
        let fields = "state,url,statusCheckRollup";
        let argv = ["pr", "view", &head, "--repo", &repo, "--json", fields];
        let done = self.run(root, &target.repo.host, &argv, None);
        let done = done.ok().filter(|d| d.ok)?;
        let json: serde_json::Value = serde_json::from_str(&done.out).ok()?;
        let url = json["url"].as_str().filter(|u| is_github_url(u))?;
        let rollup = json["statusCheckRollup"]
            .as_array()
            .map_or(&[][..], Vec::as_slice);
        Some(PrStatus {
            state: json["state"].as_str()?.to_ascii_uppercase(),
            url: url.to_string(),
            checks: summarise(rollup),
        })
    }
}

#[cfg(all(test, unix))]
#[path = "gh_tests.rs"]
mod tests;
