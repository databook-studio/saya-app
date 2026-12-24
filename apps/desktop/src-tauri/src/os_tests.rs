use std::path::Path;

use super::{installer_stub, strip_verbatim};

#[test]
fn a_verbatim_path_becomes_the_ordinary_one() {
    let plain = |p: &str| strip_verbatim(p);
    assert_eq!(
        plain(r"\\?\C:\Users\me\site").as_deref(),
        Some(r"C:\Users\me\site")
    );
    assert_eq!(plain(r"\\?\d:\").as_deref(), Some(r"d:\"));
    assert_eq!(
        plain(r"\\?\UNC\server\share\a b").as_deref(),
        Some(r"\\server\share\a b")
    );
}

#[test]
fn a_path_that_would_change_its_meaning_keeps_its_prefix() {
    for kept in [
        r"C:\Users\me",
        r"\\server\share",
        "/work/notes",
        r"\\?\Volume{8c1f}\x",
        r"\\?\C:\a\nul\b",
        r"\\?\C:\a\CON.txt",
        r"\\?\C:\a\com1",
        r"\\?\C:\a\trailing.",
        r"\\?\C:\a\trailing \b",
    ] {
        assert_eq!(strip_verbatim(kept), None, "{kept}");
    }
}

/// Every child process and every canonical path goes through `os`, so a new one cannot bring
/// back the console flash or the prefix. `power/awake.rs` runs only on macOS.
#[test]
fn nothing_else_starts_a_process_or_resolves_a_path() {
    fn walk(dir: &Path, found: &mut Vec<String>) {
        for entry in std::fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            let name = path.to_string_lossy().replace('\\', "/");
            if path.is_dir() {
                walk(&path, found);
            } else if !name.ends_with("tests.rs")
                && !name.ends_with("/os.rs")
                && !name.ends_with("power/awake.rs")
            {
                let text = std::fs::read_to_string(&path).unwrap();
                // Inline test blocks sit at the end of a file and may call these freely.
                let code = text.split("mod tests {").next().unwrap_or_default();
                let code = code.split("mod test_support {").next().unwrap_or_default();
                for banned in ["Command::new(", ".canonicalize()"] {
                    if code.contains(banned) {
                        found.push(format!("{name}: {banned}"));
                    }
                }
            }
        }
    }
    let mut found = Vec::new();
    walk(
        &Path::new(env!("CARGO_MANIFEST_DIR")).join("src"),
        &mut found,
    );
    assert!(found.is_empty(), "use crate::os instead: {found:#?}");
}

#[test]
fn the_macs_stub_git_is_not_run_without_the_developer_tools() {
    let stub = Path::new("/usr/bin/git");
    assert!(installer_stub(stub, None));
    assert!(installer_stub(stub, Some(Path::new("/nowhere"))));
    let tools = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tools.path().join("usr/bin")).unwrap();
    std::fs::write(tools.path().join("usr/bin/git"), "").unwrap();
    assert!(!installer_stub(stub, Some(tools.path())));
    assert!(!installer_stub(Path::new("/opt/homebrew/bin/git"), None));
}
