//! Which of a repository's own Git settings are known to be harmless: none of them can start a
//! program, or point one of the app's git calls at something that would. Everything not listed
//! here needs the user's trust.

/// Section and the names in it that are harmless without a subsection (`section.name`).
const PLAIN: &[(&str, &str)] = &[
    (
        "core",
        // `hookspath` and `fsmonitor` can name programs, but every call here overrides them.
        "repositoryformatversion filemode bare logallrefupdates ignorecase precomposeunicode \
         symlinks autocrlf eol safecrlf longpaths protecthfs protectntfs quotepath abbrev \
         compression loosecompression bigfilethreshold untrackedcache commitgraph \
         multipackindex sparsecheckout sparsecheckoutcone sharedrepository trustctime \
         checkstat fscache preloadindex whitespace splitindex manyfiles hidedotfiles \
         fsyncobjectfiles hookspath fsmonitor excludesfile",
    ),
    ("blame", "ignorerevsfile"),
    ("rerere", "enabled"),
    ("feature", "manyfiles"),
    ("pack", "usesparse"),
    ("http", "postbuffer version"),
    ("index", "sparse"),
    (
        "extensions",
        "worktreeconfig objectformat partialclone refstorage relativeworktrees preciousobjects",
    ),
    ("branch", "sort autosetupmerge autosetuprebase"),
    ("user", "name email signingkey useconfigonly"),
    ("author", "name email"),
    ("committer", "name email"),
    ("commit", "gpgsign"),
    ("tag", "gpgsign sort"),
    ("pull", "rebase ff"),
    ("push", "default autosetupremote followtags"),
    ("fetch", "prune prunetags writecommitgraph"),
    ("merge", "conflictstyle ff stat"),
    ("rebase", "autostash autosquash updaterefs"),
    ("init", "defaultbranch"),
    ("gc", "auto autopacklimit autodetach"),
    ("maintenance", "auto strategy"),
    (
        "diff",
        "algorithm renames noprefix mnemonicprefix colormoved context interhunkcontext",
    ),
    (
        "status",
        "showuntrackedfiles relativepaths short branch submodulesummary",
    ),
    ("log", "date decorate abbrevcommit"),
    ("lfs", "repositoryformatversion"),
    ("submodule", "active"),
    ("gui", "wmstate geometry gcwarning"),
];

/// The same for `section.<anything>.name`.
const NAMED: &[(&str, &str)] = &[
    (
        "remote",
        "fetch push prune tagopt skipdefaultupdate skipfetchall promisor partialclonefilter \
         gh-resolved glab-resolved followremotehead",
    ),
    (
        "branch",
        "merge rebase description vscode-merge-base gh-merge-base github-pr-owner-number \
         github-pr-base-branch",
    ),
    (
        "submodule",
        "url active branch ignore fetchrecursesubmodules",
    ),
    ("lfs", "access"),
    ("filter", "required"),
];

fn listed(table: &[(&str, &str)], section: &str, name: &str) -> bool {
    table
        .iter()
        .any(|(s, names)| *s == section && names.split_whitespace().any(|n| n == name))
}

/// Settings that make git fetch by itself unless it can be told not to.
pub fn needs_no_lazy_fetch(key: &str) -> bool {
    key == "extensions.partialclone"
        || (key.starts_with("remote.")
            && (key.ends_with(".promisor") || key.ends_with(".partialclonefilter")))
}

/// `git version 2.45.0` and later know `GIT_NO_LAZY_FETCH`.
pub fn knows_no_lazy_fetch(version: &str) -> bool {
    let mut parts = version
        .trim_start_matches("git version ")
        .split('.')
        .map(|p| p.parse::<u32>().ok());
    matches!((parts.next(), parts.next()), (Some(Some(major)), Some(Some(minor))) if (major, minor) >= (2, 45))
}

/// Whether a setting names a program for git to run.
pub fn runs_a_program(key: &str) -> bool {
    let (section, rest) = key.split_once('.').unwrap_or((key, ""));
    let name = rest.rsplit_once('.').map_or(rest, |(_, n)| n);
    match section {
        "filter" => matches!(name, "clean" | "smudge" | "process"),
        "core" => matches!(
            name,
            "sshcommand" | "gitproxy" | "askpass" | "pager" | "editor" | "alternaterefscommand"
        ),
        "gpg" => matches!(name, "program" | "defaultkeycommand"),
        "diff" => matches!(name, "external" | "command" | "textconv"),
        "merge" => name == "driver",
        "credential" => name == "helper",
        "remote" => matches!(name, "uploadpack" | "receivepack" | "vcs"),
        "alias" | "sequence" | "hook" | "uploadpack" => true,
        _ => false,
    }
}

/// An address that git reaches over the network. A local path (whose own hooks git would run
/// on a push), `ext::` and every other remote helper are not.
pub fn network_address(value: &str) -> bool {
    if value.contains("::") || value.starts_with('-') || value.chars().any(char::is_control) {
        return false;
    }
    if let Some((scheme, rest)) = value.split_once("://") {
        return matches!(scheme, "https" | "http" | "ssh" | "git")
            && !rest.is_empty()
            && !rest.starts_with('-');
    }
    // `[user@]host:path`. A one-letter host is a Windows drive.
    value.split_once(':').is_some_and(|(before, _)| {
        let host = before.rsplit_once('@').map_or(before, |(_, h)| h);
        host.len() > 1
            && !before.starts_with('.')
            && !before.contains(['/', '\\'])
            && host
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c))
    })
}

/// Whether one setting from a repository's own configuration may be used without asking.
/// `key` is as `git config --list` prints it: lowercase section and name.
pub fn harmless(key: &str, value: &str) -> bool {
    let Some((section, rest)) = key.split_once('.') else {
        return false;
    };
    let (subsection, name) = match rest.rsplit_once('.') {
        Some((sub, name)) => (Some(sub), name),
        None => (None, rest),
    };
    match (section, subsection, name) {
        ("color" | "advice", _, _) => true,
        // Editor notes about a branch.
        ("branch", Some(_), name) if name.starts_with("gk-") => true,
        // git reads these paths; a network share would be contacted just by reading.
        ("core", None, "excludesfile" | "attributesfile")
        | ("blame", None, "ignorerevsfile")
        | ("commit", None, "template") => !value.replace('\\', "/").starts_with("//"),
        // `git mergetool` sources a file by this name: a plain name cannot be a path.
        ("merge", None, "tool") => value
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || "-_".contains(c)),
        ("lfs", None, "url") => network_address(value),
        ("remote", Some(_), "mirror") => value == "false",
        // git itself reads none of git-flow's settings. Its hooks folder is judged apart.
        ("gitflow", _, _) => key != "gitflow.path.hooks",
        ("remote", Some(_), "url" | "pushurl") => network_address(value),
        ("branch", Some(_), "remote" | "pushremote") | ("remote", None, "pushdefault") => {
            !value.contains(['/', '\\', ':']) || network_address(value)
        }
        (_, Some(_), _) => listed(NAMED, section, name),
        (_, None, _) => listed(PLAIN, section, name),
    }
}

#[cfg(test)]
#[path = "git_keys_tests.rs"]
mod tests;
