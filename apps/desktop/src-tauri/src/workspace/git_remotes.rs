//! Where a folder's remotes lead: the addresses git resolves them to, and the old one-file
//! remotes, which are not settings at all.

use std::io::Read as _;
use std::path::{Path, PathBuf};

use super::git_exec::{line, lines_of};
use super::git_inspect::{CONFIG_CAP, Setting, ask, unreadable};
use super::git_keys::network_address;
use crate::error::AppError;

const MAX_REMOTES: usize = 50;
const MAX_REMOTE_FILES: usize = 100;
/// A remotes file is read whole; a longer one is refused.
const FILE_CAP: u64 = 64 * 1024;

fn common_dir(dir: &Path) -> Result<PathBuf, AppError> {
    let done = ask(dir, &["rev-parse", "--git-common-dir"], CONFIG_CAP)?;
    if !done.ok || done.out.contains('\u{fffd}') {
        return Err(unreadable(&done.err));
    }
    Ok(dir.join(line(&done.out)))
}

/// `$GIT_COMMON_DIR/remotes/<name>` and `branches/<name>` name remotes too.
pub(super) fn remote_files(
    dir: &Path,
    prefix: &str,
    found: &mut Vec<Setting>,
) -> Result<(), AppError> {
    let common = common_dir(dir)?;
    let refused = || unreadable("Its remotes files cannot be read in full.");
    for kind in ["remotes", "branches"] {
        let entries = match std::fs::read_dir(common.join(kind)) {
            Ok(entries) => entries,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => continue,
            Err(_) => return Err(refused()),
        };
        let mut files = Vec::new();
        for entry in entries {
            files.push(entry.map_err(|_| refused())?.path());
            if files.len() > MAX_REMOTE_FILES {
                return Err(refused());
            }
        }
        files.sort();
        for file in files {
            // macOS's Finder leaves this behind; it is no remote.
            if file.file_name().is_some_and(|n| n == ".DS_Store") {
                continue;
            }
            let name = file
                .file_name()
                .and_then(|n| n.to_str())
                .ok_or_else(refused)?;
            // The type first: opening a pipe would wait for a writer.
            if !file.is_file() {
                return Err(refused());
            }
            let mut bytes = Vec::new();
            std::fs::File::open(&file)
                .and_then(|open| open.take(FILE_CAP + 1).read_to_end(&mut bytes))
                .map_err(|_| refused())?;
            if bytes.len() as u64 > FILE_CAP {
                return Err(refused());
            }
            found.push(Setting::new(
                format!("{prefix}{kind}/{name}"),
                String::from_utf8(bytes).map_err(|_| refused())?,
                file.to_string_lossy().into_owned(),
            ));
        }
    }
    Ok(())
}

fn config_file(dir: &Path) -> Result<String, AppError> {
    Ok(common_dir(dir)?
        .join("config")
        .to_string_lossy()
        .into_owned())
}

/// Where git would really go for each remote, after its own rewriting. A remote without an
/// address is taken by git for a path: with a folder of that name inside, a push would run
/// that folder's hooks. Returns the remotes whose every address is on the network.
pub(super) fn addresses(
    dir: &Path,
    top: &Path,
    named: &[String],
    found: &mut Vec<Setting>,
) -> Result<Vec<String>, AppError> {
    let listed = ask(dir, &["remote"], CONFIG_CAP)?;
    if !listed.ok || listed.out.contains('\u{fffd}') {
        return Err(unreadable(&listed.err));
    }
    let mut names: Vec<&str> = named.iter().map(String::as_str).collect();
    names.extend(lines_of(&listed.out));
    names.sort_unstable();
    names.dedup();
    // An address written where a name goes was judged with the setting that holds it.
    names.retain(|n| !(n.is_empty() || *n == "." || n.contains(['/', '\\', ':'])));
    if names.len() > MAX_REMOTES {
        found.push(Setting::new(
            "more remotes than can be checked".into(),
            String::new(),
            config_file(dir)?,
        ));
        return Ok(Vec::new());
    }
    let mut on_network = Vec::new();
    for name in names {
        let mut all = true;
        for push in [false, true] {
            let mut args = vec!["remote", "get-url", "--all"];
            if push {
                args.push("--push");
            }
            args.extend(["--", name]);
            let done = ask(dir, &args, CONFIG_CAP)?;
            if done.out.contains('\u{fffd}') {
                return Err(unreadable("An address is not text."));
            }
            let urls: Vec<&str> = if done.ok {
                lines_of(&done.out).collect()
            } else {
                vec![name]
            };
            for url in urls {
                // The user's own settings may name a remote that this repository lacks.
                let nowhere = url == name
                    && !named.iter().any(|n| n == name)
                    && !top.join(name).exists()
                    && !dir.join(name).exists();
                if network_address(url) {
                    continue;
                }
                all = false;
                // Said once: by the remote's own url setting, or by this line.
                let line = format!("address of remote {name}");
                let own = [
                    format!("remote.{name}.url"),
                    format!("remote.{name}.pushurl"),
                    line.clone(),
                ];
                if nowhere
                    || found
                        .iter()
                        .any(|s| s.value == url && own.contains(&s.name))
                {
                    continue;
                }
                found.push(Setting::new(line, url.to_string(), config_file(dir)?));
            }
        }
        if all {
            on_network.push(name.to_string());
        }
    }
    Ok(on_network)
}
