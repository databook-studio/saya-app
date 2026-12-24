//! The questions the user is asked, and source-level guards for the ship commands.

use super::*;
use crate::workspace::pr_target::Repo;

const SOURCE: &str = include_str!("ship_commands.rs");
const GIT: &str = include_str!("ship_git.rs");
const GH: &str = include_str!("gh.rs");

fn plan(branch: &str, is_default: bool) -> PushPlan {
    PushPlan {
        branch: branch.into(),
        remote: "origin".into(),
        urls: vec!["https://github.com/o/r.git".into()],
        is_default,
    }
}

fn body(name: &str) -> &'static str {
    let after = SOURCE
        .split(&format!("pub async fn {name}"))
        .nth(1)
        .unwrap();
    after.split("#[tauri::command]").next().unwrap()
}

#[test]
fn the_push_question_names_the_remote_the_address_and_the_branch() {
    let q = push_question(&plan("feature/x", false));
    for part in ["feature/x", "origin", "https://github.com/o/r.git"] {
        assert!(q.contains(part), "{part}");
    }
    assert!(!q.contains("default branch"));
}

#[test]
fn pushing_the_default_branch_is_said_in_so_many_words() {
    let q = push_question(&plan("main", true));
    assert!(q.contains("default branch") && q.contains("main"));
}

fn target_of(owner: &str, base: &str) -> Target {
    let repo = |owner: &str| Repo {
        host: "github.com".into(),
        owner: owner.into(),
        name: "site".into(),
    };
    Target {
        repo: repo(owner),
        base: base.into(),
        from: repo("me"),
        branch: "feature/x".into(),
    }
}

#[test]
fn the_pull_request_question_names_the_repository_the_base_and_the_branch() {
    let q = pr_question(&target_of("up", "trunk"), "Fix the thing");
    for part in [
        "up/site on github.com",
        "into branch trunk",
        "feature/x",
        "me/site",
        "Fix the thing",
    ] {
        assert!(q.contains(part), "{part}: {q}");
    }
    assert!(pr_question(&target_of("me", "main"), "").contains("commits"));
}

#[test]
fn a_fork_is_asked_about_with_both_repositories_named() {
    let targets = [target_of("up", "trunk"), target_of("me", "main")];
    let q = fork_question(&targets[0], &targets[1], "Fix");
    for part in [
        "up/site",
        "me/site",
        "github.com",
        "trunk",
        "main",
        "Fix",
        "hooks",
    ] {
        assert!(q.contains(part), "{part}: {q}");
    }
}

#[test]
fn only_a_button_that_names_a_repository_picks_it() {
    let labels = ["Into up/site".to_string(), "Into me/site".to_string()];
    let picked = |answer| picked(&answer, &labels);
    assert_eq!(picked(MessageDialogResult::Yes), Some(0));
    assert_eq!(picked(MessageDialogResult::No), Some(1));
    assert_eq!(
        picked(MessageDialogResult::Custom("Into me/site".into())),
        Some(1)
    );
    for other in [
        MessageDialogResult::Cancel,
        MessageDialogResult::Ok,
        MessageDialogResult::Custom("Cancel".into()),
    ] {
        assert_eq!(picked(other), None);
    }
}

#[test]
fn every_folder_command_resolves_through_the_roots_first() {
    for name in ["git_push", "pr_create", "pr_status"] {
        assert!(body(name).contains("ws.roots.workspace("), "{name}");
    }
}

#[test]
fn nothing_runs_before_the_user_has_answered_the_native_question() {
    let push = body("git_push");
    assert!(push.find("ask(").unwrap() < push.find("ship_git::push").unwrap());
    let create = body("pr_create");
    let chosen = create.find("choose(").unwrap();
    assert!(chosen < create.find("create_pr").unwrap());
    assert!(create.find("ready(").unwrap() < chosen);
    // Both kinds of question are asked in the native dialog.
    let choose = SOURCE.split("fn choose").nth(1).unwrap();
    assert!(choose.contains("ask(") && choose.contains("fork_question("));
    assert!(
        create.contains("is_default"),
        "a pull request from the default branch is refused"
    );
}

#[test]
fn the_webview_supplies_no_program_remote_ref_or_flag() {
    for name in ["git_push", "pr_status"] {
        let signature = SOURCE
            .split(&format!("pub async fn {name}"))
            .nth(1)
            .unwrap();
        let signature = signature.split(") -> ").next().unwrap();
        assert!(
            !signature.contains("remote") && !signature.contains("branch"),
            "{name}"
        );
    }
    let create = SOURCE.split("pub async fn pr_create").nth(1).unwrap();
    let create = create.split(") -> ").next().unwrap();
    assert!(create.contains("title: String") && create.contains("body: String"));
    assert!(!create.contains("branch") && !create.contains("remote"));
}

#[test]
fn a_push_that_would_leave_files_behind_is_refused_before_the_question() {
    let push = body("git_push");
    assert!(push.find("ship_lfs::check").unwrap() < push.find("ask(").unwrap());
}

#[test]
fn a_link_is_opened_only_after_the_github_check() {
    let open = body("pr_open");
    assert!(open.find("is_github_url").unwrap() < open.find("open_url").unwrap());
}

#[test]
fn no_force_and_no_other_remote_exist_in_the_code() {
    let code = |s: &'static str| s.split("#[cfg(test)]").next().unwrap();
    for text in [code(GIT), code(GH), code(SOURCE)] {
        for flag in [
            "--force",
            "\"-f\"",
            "--force-with-lease",
            "--mirror",
            "--delete",
            "+refs",
        ] {
            assert!(!text.contains(flag), "{flag}");
        }
    }
    assert!(code(GIT).contains("const REMOTE: &str = \"origin\""));
}
