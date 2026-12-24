//! The one place a git command is built, so that no call can leave these off: no hook of the
//! folder, no file-system monitor or pager program, no recursion into submodules, nothing
//! fetched unasked, and only network protocols. gh starts git itself and gets the same through
//! the environment.

use std::ffi::OsStr;
use std::path::Path;
use std::process::Command;

const PROTOCOLS: &str = "https:http:ssh:git";

/// Passed as `-c` to git, and as `GIT_CONFIG_*` to the git that gh starts.
fn overrides() -> [(&'static str, &'static str); 6] {
    [
        (
            "core.hooksPath",
            crate::os::NO_HOOKS.trim_start_matches("core.hooksPath="),
        ),
        ("core.fsmonitor", "false"),
        ("core.pager", "cat"),
        ("color.ui", "false"),
        ("submodule.recurse", "false"),
        ("push.recurseSubmodules", "no"),
    ]
}

fn environment(command: &mut Command) {
    command
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_EXTERNAL_DIFF", "")
        .env("GIT_EDITOR", "true")
        .env("GIT_PAGER", "cat")
        // A partial clone fetches missing objects by itself; reading must not.
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_ALLOW_PROTOCOL", PROTOCOLS);
    // The folder alone says which repository this is.
    for name in [
        "GIT_DIR",
        "GIT_WORK_TREE",
        "GIT_COMMON_DIR",
        "GIT_INDEX_FILE",
    ] {
        command.env_remove(name);
    }
}

/// `program` run as git in `root`; the caller adds the subcommand.
pub fn at(program: impl AsRef<OsStr>, root: &Path) -> Command {
    let mut command = crate::os::command(program);
    for (key, value) in overrides() {
        command.arg("-c").arg(format!("{key}={value}"));
    }
    command.arg("-C").arg(root).env("LC_ALL", "C");
    environment(&mut command);
    command
}

/// git outside any folder, only to ask what it is.
pub fn version(program: impl AsRef<OsStr>) -> Command {
    let mut command = crate::os::command(program);
    command.arg("--version");
    environment(&mut command);
    command
}

/// For something the user asked for that checks files out: a partial clone may then fetch them.
pub fn allow_lazy_fetch(command: &mut Command) {
    command.env_remove("GIT_NO_LAZY_FETCH");
}

/// For a push to an address the user trusted that is not on the network: a local folder
/// (`file`) or a remote helper.
pub fn allow_protocols(command: &mut Command, trusted: &[String]) {
    if !trusted.is_empty() {
        let all = format!("{PROTOCOLS}:{}", trusted.join(":"));
        command.env("GIT_ALLOW_PROTOCOL", all);
    }
}

/// The same rules for the git that another program (gh) starts.
pub fn for_child_git(command: &mut Command) {
    let all = overrides();
    command.env("GIT_CONFIG_COUNT", all.len().to_string());
    for (i, (key, value)) in all.iter().enumerate() {
        command.env(format!("GIT_CONFIG_KEY_{i}"), key);
        command.env(format!("GIT_CONFIG_VALUE_{i}"), value);
    }
    environment(command);
}

#[cfg(test)]
#[path = "git_command_tests.rs"]
mod tests;
