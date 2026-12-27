use std::fs;
use std::path::Path;

use super::*;

fn sources(dir: &Path, out: &mut Vec<(String, String)>) {
    for entry in fs::read_dir(dir).unwrap() {
        let path = entry.unwrap().path();
        let name = path.file_name().unwrap().to_string_lossy().into_owned();
        if path.is_dir() {
            sources(&path, out);
        } else if name.ends_with(".rs") && !name.ends_with("tests.rs") {
            let text = fs::read_to_string(&path).unwrap();
            // What follows the test marker never ships.
            let shipped = text.split("#[cfg(test)]").next().unwrap().to_string();
            out.push((name, shipped));
        }
    }
}

#[test]
fn no_other_place_builds_a_git_command() {
    let mut all = Vec::new();
    sources(&Path::new(env!("CARGO_MANIFEST_DIR")).join("src"), &mut all);
    for (name, text) in all {
        if name == "git_command.rs" {
            continue;
        }
        assert!(!text.contains("Command::new(\"git"), "{name}");
        assert!(!text.contains("arg(\"-C\")"), "{name}");
        assert!(!text.contains("command(crate::os::git"), "{name}");
        // Besides git_command, only these start a program at all, and none of them is git.
        let others = ["os.rs", "gh.rs", "mod.rs", "awake.rs", "pr_target.rs"];
        // login_shell.rs asks the account's shell for its PATH.
        if !others.contains(&name.as_str()) && name != "login_shell.rs" {
            assert!(!text.contains("os::command("), "{name}");
        }
    }
}

#[test]
fn every_git_command_switches_hooks_and_lazy_fetching_off() {
    let command = at("git", Path::new("/w"));
    let args: Vec<_> = command.get_args().map(|a| a.to_string_lossy()).collect();
    assert!(args.iter().any(|a| a == crate::os::NO_HOOKS), "{args:?}");
    let env = |name: &str| {
        command
            .get_envs()
            .find(|(k, _)| *k == OsStr::new(name))
            .and_then(|(_, v)| v)
            .map(|v| v.to_string_lossy().into_owned())
    };
    assert_eq!(env("GIT_NO_LAZY_FETCH").as_deref(), Some("1"));
    assert_eq!(env("GIT_ALLOW_PROTOCOL").as_deref(), Some(PROTOCOLS));

    let mut child = Command::new("gh");
    for_child_git(&mut child);
    let envs: Vec<String> = child
        .get_envs()
        .filter_map(|(k, v)| Some(format!("{}={}", k.to_str()?, v?.to_str()?)))
        .collect();
    for needle in [
        "core.hooksPath",
        "core.fsmonitor",
        "core.pager",
        "GIT_NO_LAZY_FETCH=1",
    ] {
        assert!(
            envs.iter().any(|e| e.contains(needle)),
            "{needle}: {envs:?}"
        );
    }
}
