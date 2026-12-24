//! Reads the configuration git itself would use in a folder, and in each checked-out submodule
//! of it, and lists the settings from those repositories that need the user's trust. Only
//! `config --list`, `rev-parse` and `ls-files` run here: none of them starts a program.
//! Remotes that git reads from files rather than its configuration need trust too.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use super::git_exec::line;
use super::git_exec::{NO_GIT, Run, WRITE_TIMEOUT, run_capped};
use super::git_keys::{harmless, knows_no_lazy_fetch, needs_no_lazy_fetch};
use super::git_remotes::{addresses, remote_files};
use crate::error::AppError;

pub(super) const CONFIG_CAP: usize = 1024 * 1024;
const INDEX_CAP: usize = 64 * 1024 * 1024;
const MAX_SUBMODULES: usize = 100;

/// One setting that needs trust. `name` starts with the submodule's path when it is in one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Setting {
    pub name: String,
    pub value: String,
    /// The file it is written in, where the user can read all of it; empty when there is none.
    pub file: String,
    /// What trust is for, to the byte: a key without a value is not one set to nothing.
    pub exact: String,
}

impl Setting {
    pub(super) fn new(name: String, value: String, file: String) -> Self {
        Self {
            exact: value.clone(),
            name,
            value,
            file,
        }
    }
}

pub(super) fn unreadable(why: &str) -> AppError {
    AppError::Denied(format!(
        "This folder's Git settings could not be read, so SAYA has not used Git here. {why}"
    ))
}

pub(super) fn ask(dir: &Path, args: &[&str], cap: usize) -> Result<Run, AppError> {
    let mut command = super::git_command::at(crate::os::git(), dir);
    command.args(args).env("GIT_OPTIONAL_LOCKS", "0");
    let done = run_capped(command, None, WRITE_TIMEOUT, cap).map_err(|e| match e {
        AppError::NotFound(_) => AppError::NotFound(NO_GIT.into()),
        other => other,
    })?;
    if done.code.is_none() || done.out.len() >= cap {
        return Err(unreadable("They are too large or took too long."));
    }
    Ok(done)
}

/// The top folder of the working tree that holds `dir`, or None when git says there is no
/// repository. Every other answer is a refusal: nothing is skipped on a guess.
fn top_of(dir: &Path) -> Result<Option<PathBuf>, AppError> {
    let inside = ask(dir, &["rev-parse", "--is-inside-work-tree"], CONFIG_CAP)?;
    if !inside.ok {
        // With LC_ALL=C. A broken `.git` file is worded differently, by version: "not a git
        // repository: <path>" or "gitfile does not point to a valid repository: <path>".
        if inside
            .err
            .starts_with("fatal: not a git repository (or any ")
        {
            return Ok(None);
        }
        return Err(unreadable(&inside.err));
    }
    if line(&inside.out) != "true" {
        return Err(AppError::Denied(
            "This folder is a bare Git repository, or inside one, so SAYA does not use Git here."
                .into(),
        ));
    }
    let done = ask(dir, &["rev-parse", "--show-toplevel"], CONFIG_CAP)?;
    let top = (done.ok && !done.out.contains('\u{fffd}'))
        .then(|| crate::os::canonical(line(&done.out)).ok())
        .flatten();
    top.map(Some)
        .ok_or_else(|| unreadable("Its top folder could not be found."))
}

/// Whether the git here can be told not to fetch by itself (2.45 and later).
fn lazy_fetch_can_be_off() -> bool {
    static CAN: OnceLock<bool> = OnceLock::new();
    *CAN.get_or_init(|| {
        let command = super::git_command::version(crate::os::git());
        run_capped(command, None, WRITE_TIMEOUT, CONFIG_CAP)
            .is_ok_and(|done| knows_no_lazy_fetch(&done.out))
    })
}

/// The repository's own settings (its config, its worktree config and what they include).
/// Returns the remotes they name.
fn own_settings(
    dir: &Path,
    top: Option<&Path>,
    prefix: &str,
    found: &mut Vec<Setting>,
) -> Result<Vec<String>, AppError> {
    let mut named = Vec::new();
    let args = [
        "config",
        "--list",
        "-z",
        "--show-scope",
        "--show-origin",
        "--includes",
    ];
    let done = ask(dir, &args, CONFIG_CAP)?;
    if !done.ok {
        return Err(unreadable(&done.err));
    }
    let fields: Vec<&str> = done.out.split('\0').collect();
    for entry in fields.as_chunks::<3>().0 {
        let (scope, origin, pair) = (entry[0], entry[1], entry[2]);
        // The user's own files and this app's `-c` arguments are theirs. Apple's git reports
        // its own file as "unknown"; a repository's files are never named by a full path there.
        let users = matches!(scope, "system" | "global" | "command")
            || (scope == "unknown"
                && origin
                    .strip_prefix("file:")
                    .is_some_and(|f| Path::new(f).is_absolute()));
        if users {
            continue;
        }
        if pair.contains('\u{fffd}') || origin.contains('\u{fffd}') {
            return Err(unreadable("A setting is not text."));
        }
        let (key, value) = pair.split_once('\n').unwrap_or((pair, ""));
        let names_remote = key == "remote.pushdefault"
            || (key.starts_with("branch.")
                && (key.ends_with(".remote") || key.ends_with(".pushremote")));
        if names_remote {
            named.push(value.to_string());
        } else if let Some(("remote", rest)) = key.split_once('.')
            && let Some((name, _)) = rest.rsplit_once('.')
        {
            named.push(name.to_string());
        }
        if harmless(key, value) && (!needs_no_lazy_fetch(key) || lazy_fetch_can_be_off()) {
            continue;
        }
        // `core.worktree` is fine when the working tree it names holds this folder.
        if key == "core.worktree"
            && top.is_some_and(|top| crate::os::canonical(dir).is_ok_and(|r| r.starts_with(top)))
        {
            continue;
        }
        // git-flow writes the repository's own hooks folder here when it sets itself up.
        if key == "gitflow.path.hooks"
            && top.is_some_and(|top| top.join(".git/hooks") == Path::new(value))
        {
            continue;
        }
        let file = origin
            .strip_prefix("file:")
            .map_or_else(String::new, |file| {
                // Relative names are from the top of the working tree.
                let base = top.unwrap_or(dir);
                base.join(file).to_string_lossy().into_owned()
            });
        found.push(Setting {
            name: format!("{prefix}{key}"),
            value: value.to_string(),
            file,
            exact: pair.to_string(),
        });
    }
    Ok(named)
}

/// The submodule paths in the index of the working tree at `top`.
fn gitlinks(top: &Path) -> Result<Vec<String>, AppError> {
    let done = ask(top, &["ls-files", "-s", "-z"], INDEX_CAP)?;
    if !done.ok {
        return Err(unreadable(&done.err));
    }
    let mut paths: Vec<String> = done
        .out
        .split('\0')
        .filter(|record| record.starts_with("160000 "))
        .filter_map(|record| record.split_once('\t').map(|(_, path)| path.to_string()))
        .collect();
    paths.dedup();
    Ok(paths)
}

/// Everything in the folder's own Git settings, and its submodules', that needs trust.
pub fn flagged(dir: &Path) -> Result<Vec<Setting>, AppError> {
    let mut found = Vec::new();
    let top = top_of(dir)?;
    let named = own_settings(dir, top.as_deref(), "", &mut found)?;
    let Some(top) = top else {
        return Ok(found);
    };
    remote_files(dir, "", &mut found)?;
    let on_network = addresses(dir, &top, &named, &mut found)?;
    // Written as something else, and rewritten by the user's own settings to a network
    // address: what git really uses is what counts.
    found.retain(|s| {
        let remote = s.name.strip_prefix("remote.").and_then(|r| {
            r.strip_suffix(".url")
                .or_else(|| r.strip_suffix(".pushurl"))
        });
        !remote.is_some_and(|n| {
            on_network.iter().any(|o| o == n) && !s.value.chars().any(char::is_control)
        })
    });
    let mut waiting = vec![(top, String::new())];
    let mut seen = 0;
    while let Some((top, prefix)) = waiting.pop() {
        for path in gitlinks(&top)? {
            let sub = top.join(&path);
            let name = format!("{prefix}{path}");
            // A name that is not text cannot be found again, so it cannot be checked.
            let text = !path.contains('\u{fffd}');
            let cloned = sub.join(".git").try_exists();
            if text && !cloned.map_err(|_| unreadable("A submodule cannot be looked into."))? {
                continue;
            }
            seen += 1;
            if !text || seen > MAX_SUBMODULES {
                found.push(Setting::new(
                    format!("{name}: a submodule that cannot be checked"),
                    String::new(),
                    String::new(),
                ));
                return Ok(found);
            }
            let inner = top_of(&sub)?;
            let prefix = format!("{name}: ");
            own_settings(&sub, inner.as_deref(), &prefix, &mut found)?;
            remote_files(&sub, &prefix, &mut found)?;
            waiting.push((sub, format!("{name}/")));
        }
    }
    Ok(found)
}
