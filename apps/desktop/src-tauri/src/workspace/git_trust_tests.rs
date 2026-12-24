use super::*;
use crate::workspace::git_exec::test_support::{git, repo};

fn folder() -> (tempfile::TempDir, PathBuf) {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    (d, root)
}

#[test]
fn a_plain_repository_needs_no_trust() {
    let (_d, root) = folder();
    assert!(inspect(&root).unwrap().settings.is_empty());
    guard(&root).unwrap();
    // Nor does a folder that is not a repository.
    guard(tempfile::tempdir().unwrap().path()).unwrap();
}

#[test]
fn trust_is_for_exactly_the_settings_that_were_shown() {
    let (_d, root) = folder();
    git(&root, &["config", "filter.x.clean", "cat"]);
    let shown = inspect(&root).unwrap();
    let refused = guard(&root).unwrap_err().to_string();
    assert!(refused.contains("filter.x.clean"), "{refused}");
    shown.trust();
    guard(&root).unwrap();
    // A harmless change keeps it; a change to what was trusted asks again.
    git(&root, &["config", "color.ui", "false"]);
    guard(&root).unwrap();
    git(&root, &["config", "filter.x.clean", "cat -u"]);
    assert!(guard(&root).is_err());
    git(&root, &["config", "filter.x.clean", "cat"]);
    guard(&root).unwrap();
    git(&root, &["config", "core.sshCommand", "ssh"]);
    assert!(guard(&root).is_err());
}

#[test]
fn trust_is_for_one_folder() {
    let (_a, a) = folder();
    let (_b, b) = folder();
    git(&a, &["config", "filter.x.clean", "cat"]);
    git(&b, &["config", "filter.x.clean", "cat"]);
    inspect(&a).unwrap().trust();
    assert!(guard(&b).is_err());
}

#[test]
fn included_and_worktree_files_are_read_too() {
    let (_d, root) = folder();
    fs::write(root.join("more"), "[core]\n\tsshCommand = id\n").unwrap();
    git(&root, &["config", "include.path", "../more"]);
    let names = inspect(&root).unwrap().names();
    assert!(names.contains(&"include.path".to_string()), "{names:?}");
    assert!(names.contains(&"core.sshcommand".to_string()), "{names:?}");

    let (_d, root) = folder();
    git(&root, &["config", "extensions.worktreeConfig", "true"]);
    git(&root, &["config", "--worktree", "filter.y.smudge", "cat"]);
    assert_eq!(inspect(&root).unwrap().names(), ["filter.y.smudge"]);
}

#[test]
fn a_folder_inside_the_repository_reads_the_same_settings() {
    let (_d, root) = folder();
    git(&root, &["config", "filter.x.clean", "cat"]);
    fs::create_dir(root.join("inner")).unwrap();
    assert!(guard(&root.join("inner")).is_err());
}

#[test]
fn what_is_shown_is_bounded_and_carries_no_password_or_hidden_character() {
    let (_d, root) = folder();
    git(
        &root,
        &[
            "config",
            "url.https://me:secret@h.example/.insteadOf",
            "a\u{202e}b",
        ],
    );
    let shown = |root: &Path| {
        let report = inspect(root).unwrap();
        format!("{}\n{}", report.names().join("\n"), report.lines())
    };
    let text = shown(&root);
    assert!(!text.contains("secret"), "{text}");
    assert!(
        text.contains("\\u{202e}") && !text.contains('\u{202e}'),
        "{text}"
    );
    for i in 0..20 {
        git(
            &root,
            &["config", &format!("filter.f{i}.clean"), &"x".repeat(500)],
        );
    }
    let text = shown(&root);
    assert!(text.contains("and 9 more"), "{text}");
    assert!(text.len() < 8000);
}

#[test]
fn saved_trust_is_read_back_and_holds_digests_only() {
    let data = tempfile::tempdir().unwrap();
    let file = data.path().join("app/git-trust.json");
    let list = [Entry {
        folder: "/w".into(),
        digest: sha256::hex(b"filter.x.clean cat"),
    }];
    save(&file, &list);
    assert!(load(&file) == list);
    assert!(!fs::read_to_string(&file).unwrap().contains("cat"));
    assert!(load(&data.path().join("none")).is_empty());
}

#[test]
fn the_hooks_folder_git_flow_writes_by_itself_is_not_asked_about() {
    let (_d, root) = folder();
    let own = root.join(".git/hooks");
    git(
        &root,
        &["config", "gitflow.path.hooks", own.to_str().unwrap()],
    );
    assert!(inspect(&root).unwrap().allowed());
    git(&root, &["config", "gitflow.path.hooks", "tools/hooks"]);
    assert!(!inspect(&root).unwrap().allowed());
}
