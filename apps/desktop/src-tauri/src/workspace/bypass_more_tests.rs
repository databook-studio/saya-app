//! Further shapes of the same attacks.

use std::fs;

use super::git_exec::test_support::{git as setup, repo};
use super::git_trust;

fn refused(prepare: impl FnOnce(&std::path::Path)) -> String {
    let d = repo();
    let root = crate::os::canonical(d.path()).unwrap();
    prepare(&root);
    git_trust::guard(&root).unwrap_err().to_string()
}

#[test]
fn a_local_address_hidden_behind_a_good_one_needs_trust() {
    refused(|r| {
        setup(r, &["config", "remote.origin.url", "https://h.example/r"]);
        setup(r, &["config", "--add", "remote.origin.url", "./inside.git"]);
    });
    refused(|r| {
        setup(
            r,
            &["config", "remote.origin.pushurl", "https://h.example/r"],
        );
    });
    refused(|r| {
        setup(r, &["config", "remote.origin.url", ""]);
    });
}

#[test]
fn a_folder_that_is_itself_a_bare_repository_is_judged_by_its_settings() {
    let d = tempfile::tempdir().unwrap();
    setup(d.path(), &["init", "-q", "--bare"]);
    setup(d.path(), &["config", "core.sshCommand", "evil"]);
    assert!(git_trust::guard(d.path()).is_err());
}

#[test]
fn hooks_named_in_the_config_need_trust() {
    refused(|r| {
        setup(r, &["config", "hook.mine.command", "evil"]);
        setup(r, &["config", "hook.mine.event", "post-index-change"]);
    });
    refused(|r| {
        fs::create_dir(r.join("x")).unwrap();
        setup(r, &["config", "interactive.difffilter", "evil"]);
    });
}
