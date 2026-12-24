use super::*;

#[test]
fn what_a_plain_clone_writes_is_harmless() {
    for (key, value) in [
        ("core.repositoryformatversion", "0"),
        ("core.filemode", "true"),
        ("core.ignorecase", "true"),
        ("core.hookspath", ".husky/_"),
        ("remote.origin.url", "https://github.com/o/r.git"),
        ("remote.origin.url", "git@github.com:o/r.git"),
        ("remote.origin.url", "ssh://git@host.example:22/r"),
        ("remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*"),
        ("branch.main.remote", "origin"),
        ("branch.feature/x.y.merge", "refs/heads/feature/x.y"),
        ("submodule.lib.url", "https://github.com/o/lib"),
        ("color.status.added", "green"),
        ("user.email", "a@b.example"),
    ] {
        assert!(harmless(key, value), "{key}={value}");
    }
}

#[test]
fn anything_that_can_start_a_program_is_not() {
    for key in [
        "filter.x.clean",
        "filter.x.smudge",
        "filter.x.process",
        "core.sshcommand",
        "core.gitproxy",
        "core.askpass",
        "core.pager",
        "core.editor",
        "core.alternaterefscommand",
        "gpg.program",
        "gpg.ssh.program",
        "gpg.ssh.defaultkeycommand",
        "diff.external",
        "diff.x.command",
        "diff.x.textconv",
        "merge.x.driver",
        "credential.helper",
        "credential.https://h.example.helper",
        "include.path",
        "includeif.gitdir:/x/.path",
        "url./tmp/evil.insteadof",
        "url.ssh://h/.pushinsteadof",
        "remote.origin.uploadpack",
        "remote.origin.receivepack",
        "remote.origin.vcs",
        "remote.origin.proxy",
        "protocol.ext.allow",
        "hook.x.command",
        "alias.status",
        "sequence.editor",
        "lfs.customtransfer.x.path",
        "submodule.lib.update",
        "uploadpack.packobjectshook",
        "gc.recentobjectshook",
        "http.sslverify",
        "nodot",
    ] {
        assert!(!harmless(key, "x"), "{key}");
    }
}

#[test]
fn a_remote_that_is_not_on_the_network_needs_trust() {
    for value in [
        "ext::sh -c id",
        "fd::7",
        "helper::address",
        "/tmp/evil.git",
        "./evil.git",
        "../evil.git",
        "evil.git",
        "file:///tmp/evil.git",
        "C:\\evil",
        "C:/evil",
        ".git:x",
        "-oProxyCommand=id:x",
        "ssh://-oProxyCommand=id/x",
        "https://h/\nx",
    ] {
        assert!(!harmless("remote.origin.url", value), "{value:?}");
        assert!(!harmless("remote.origin.pushurl", value), "{value:?}");
    }
    assert!(!harmless("branch.main.remote", "../evil.git"));
}

#[test]
fn what_editors_and_tools_commonly_write_is_harmless() {
    for (key, value) in [
        ("branch.main.github-pr-base-branch", "o#r#main"),
        ("branch.main.gk-merge-target", "origin/main"),
        ("branch.main.gk-last-accessed", "2026-01-01"),
        ("blame.ignorerevsfile", ".git-blame-ignore-revs"),
        ("core.excludesfile", "/Users/me/.gitignore_global"),
        ("core.excludesfile", "~/.gitignore"),
        ("http.postbuffer", "524288000"),
        ("index.sparse", "false"),
        ("gitflow.branch.master", "main"),
        ("gitflow.prefix.feature", "feature/"),
    ] {
        assert!(harmless(key, value), "{key}={value}");
    }
}

#[test]
fn their_neighbours_that_can_run_or_fetch_are_not() {
    for (key, value) in [
        ("core.excludesfile", r"\\host\share\ignore"),
        ("blame.ignorerevsfile", "//host/share/revs"),
        ("gitflow.path.hooks", "/elsewhere/hooks"),
        ("http.proxy", "http://h.example"),
        ("branch.main.gkcommand", "x"),
    ] {
        assert!(!harmless(key, value), "{key}={value}");
    }
}

/// Older git fetches on its own whatever it is told, so there these settings need trust.
#[test]
fn only_git_245_and_later_can_be_told_not_to_fetch() {
    for new in [
        "git version 2.45.0",
        "git version 2.50.1 (Apple Git-155)",
        "git version 3.0.0",
    ] {
        assert!(knows_no_lazy_fetch(new), "{new}");
    }
    for old in [
        "git version 2.44.9.windows.1",
        "git version 1.99",
        "git",
        "",
    ] {
        assert!(!knows_no_lazy_fetch(old), "{old}");
    }
    assert!(needs_no_lazy_fetch("remote.origin.promisor"));
    assert!(needs_no_lazy_fetch("extensions.partialclone"));
    assert!(!needs_no_lazy_fetch("remote.origin.url"));
}

#[test]
fn more_everyday_settings_are_harmless_and_their_dangerous_forms_are_not() {
    for (key, value) in [
        ("rerere.enabled", "true"),
        ("commit.template", "/Users/me/.gitmessage"),
        ("feature.manyfiles", "true"),
        ("merge.stat", "false"),
        ("status.submodulesummary", "true"),
        ("fetch.writecommitgraph", "true"),
        ("pack.usesparse", "true"),
        ("gui.gcwarning", "false"),
        ("http.version", "HTTP/1.1"),
        ("core.attributesfile", "/Users/me/.gitattributes"),
        ("merge.tool", "vimdiff"),
        ("lfs.url", "https://lfs.example/o/r"),
    ] {
        assert!(harmless(key, value), "{key}={value}");
    }
    for (key, value) in [
        ("commit.template", r"\\host\share\t"),
        ("core.attributesfile", "//host/share/a"),
        ("merge.tool", "../../evil"),
        ("merge.tool", "x;id"),
        ("lfs.url", "file:///tmp/x"),
        ("lfs.url", "./x"),
        ("remote.origin.mirror", "true"),
    ] {
        assert!(!harmless(key, value), "{key}={value}");
    }
}

#[test]
fn a_mirror_that_is_off_asks_for_nothing() {
    assert!(harmless("remote.origin.mirror", "false"));
    assert!(!harmless("remote.origin.mirror", "true"));
    assert!(!harmless("remote.origin.mirror", ""));
}
