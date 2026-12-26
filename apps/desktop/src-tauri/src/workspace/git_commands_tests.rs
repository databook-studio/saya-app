//! Source-level guards for the git and worktree commands.

const SOURCE: &str = include_str!("git_commands.rs");
const COMMANDS: &str = include_str!("commands.rs");
const WORKTREE: &str = include_str!("worktree.rs");

fn body(name: &str) -> &'static str {
    let after = SOURCE
        .split(&format!("pub async fn {name}"))
        .nth(1)
        .unwrap();
    after.split("#[tauri::command]").next().unwrap()
}

#[test]
fn every_folder_command_resolves_through_the_roots_first() {
    for name in [
        "git_stage",
        "git_unstage",
        "git_stage_all",
        "git_commit",
        "git_last_commit",
        "git_new_branch",
        "git_branches",
        "git_switch",
        "git_discard",
        "worktree_create",
        "worktree_remove",
    ] {
        assert!(body(name).contains("ws.roots.workspace("), "{name}");
    }
}

#[test]
fn destructive_commands_ask_natively_before_acting() {
    let discard = body("git_discard");
    assert!(discard.find("ask(").unwrap() < discard.find("git_write::discard").unwrap());
    let remove = body("worktree_remove");
    assert!(remove.find("ask(").unwrap() < remove.find("worktree::remove").unwrap());
    assert!(remove.matches("ask(").count() == 2);
}

#[test]
fn copy_commands_act_only_on_recorded_copies_and_removal_asks_first() {
    for name in ["worktree_state", "worktree_remove_clean", "worktree_reveal"] {
        assert!(body(name).contains("copy_of(&ws, &path)"), "{name}");
    }
    let remove = body("worktree_remove_clean");
    assert!(remove.find("ask(").unwrap() < remove.find("worktree::remove_clean").unwrap());
}

#[test]
fn no_command_takes_a_program_a_ref_or_a_flag_from_the_webview_for_worktrees() {
    // create takes the folder and the first prompt as a hint; the name is built in Rust from
    // a sanitised slug of it, and the hint reaches nothing else.
    let create = SOURCE.split("pub async fn worktree_create").nth(1).unwrap();
    let signature = create.split(") -> ").next().unwrap();
    assert!(
        signature.contains("cwd: String")
            && !signature.contains("name")
            && !signature.contains("branch")
            && signature.contains("hint: Option<String>")
    );
    let make = WORKTREE.split("pub fn create").nth(1).unwrap();
    let make = make.split("pub struct Unsaved").next().unwrap();
    assert_eq!(
        make.matches("hint").count(),
        2,
        "only `hint: &str` and `slug(hint)`"
    );
    assert!(make.contains("slug(hint)"));
}

#[test]
fn a_root_is_granted_only_by_the_dialogs_and_by_a_worktree_the_app_just_made() {
    assert_eq!(COMMANDS.matches(".grant(").count(), 1);
    assert_eq!(SOURCE.matches(".grant(").count(), 0);
    assert_eq!(WORKTREE.matches(".grant(").count(), 1);
    let create = WORKTREE.split("pub fn create").nth(1).unwrap();
    let create = create.split("pub struct Unsaved").next().unwrap();
    assert!(create.find("worktree\", \"add\"").unwrap() < create.find(".grant(").unwrap());
}

#[test]
fn git_runs_through_one_hardened_runner_with_no_shell() {
    let built = include_str!("git_command.rs");
    for needle in [
        "crate::os::NO_HOOKS",
        "core.fsmonitor",
        "GIT_TERMINAL_PROMPT",
    ] {
        assert!(built.contains(needle), "{needle}");
    }
    assert!(include_str!("git_exec.rs").contains("git_command::at("));
    // No hook can be found there: the null device of this system.
    let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
    assert_eq!(crate::os::NO_HOOKS, format!("core.hooksPath={null}"));
    for source in [include_str!("git_write.rs"), WORKTREE] {
        assert!(
            !source.contains("Command::new"),
            "git must go through git_exec"
        );
        assert!(!source.contains("\"clean\"") && !source.contains("\"push\""));
    }
}
