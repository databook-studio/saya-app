//! "Open in editor" hands a file to the OS default app. That must never run a program, so only
//! document, image, code and media types reach the OS; everything else is refused here.

use std::collections::HashSet;
use std::path::Path;
use std::sync::LazyLock;

use serde::Deserialize;

/// One list for the check here and for the page's "Open" button.
const TYPES: &str = include_str!("../../../../../packages/ui/src/utils/openable.json");

#[derive(Default, Deserialize)]
struct Types {
    extensions: HashSet<String>,
    names: HashSet<String>,
}

static ALLOWED: LazyLock<Types> = LazyLock::new(|| serde_json::from_str(TYPES).unwrap_or_default());

/// A regular file of a listed type that is not marked as a program.
pub fn is_safe_to_open(path: &Path) -> bool {
    let lower =
        |part: Option<&std::ffi::OsStr>| part.and_then(|p| p.to_str()).map(str::to_ascii_lowercase);
    let listed = lower(path.extension()).is_some_and(|e| ALLOWED.extensions.contains(&e))
        || lower(path.file_name()).is_some_and(|n| ALLOWED.names.contains(&n));
    listed && path.is_file() && !is_executable(path)
}

#[cfg(unix)]
fn is_executable(path: &Path) -> bool {
    use std::os::unix::fs::PermissionsExt as _;
    path.metadata()
        .is_ok_and(|m| m.is_file() && m.permissions().mode() & 0o111 != 0)
}

#[cfg(not(unix))]
fn is_executable(_: &Path) -> bool {
    false
}

#[cfg(test)]
mod tests {
    use super::*;

    fn made(dir: &Path, name: &str) -> std::path::PathBuf {
        let path = dir.join(name);
        std::fs::write(&path, "x").unwrap();
        path
    }

    #[test]
    fn documents_images_code_and_media_open() {
        let d = tempfile::tempdir().unwrap();
        for ok in [
            "a.md",
            "b.txt",
            "c.rs",
            "d.PDF",
            "e.png",
            "f.mp4",
            "Makefile",
            ".gitignore",
        ] {
            assert!(is_safe_to_open(&made(d.path(), ok)), "{ok}");
        }
    }

    #[test]
    fn everything_else_is_refused() {
        let d = tempfile::tempdir().unwrap();
        for bad in [
            "x.command",
            "x.SH",
            "x.app",
            "x.exe",
            "x.workflow",
            "x.py",
            "x.js",
            "x.rb",
            "x.terminal",
            "x.pyw",
            "x.reg",
            "x.msp",
            "x.cpl",
            "x.pif",
            "x.msc",
            "x.inf",
            "x.chm",
            "x.appref-ms",
            "x.settingcontent-ms",
            "x.search-ms",
            "x.iso",
            "x.diagcab",
            "x.fileloc",
            "x.inetloc",
            "x.mobileconfig",
            "x.prefpane",
            "x.docm",
            "x.unknown",
            "noext",
        ] {
            assert!(!is_safe_to_open(&made(d.path(), bad)), "{bad}");
        }
        // A folder, even one that is named like a document, and a file that is not there.
        std::fs::create_dir(d.path().join("folder.md")).unwrap();
        for bad in ["folder.md", "missing.md"] {
            assert!(!is_safe_to_open(&d.path().join(bad)), "{bad}");
        }
    }

    #[cfg(unix)]
    #[test]
    fn an_executable_file_is_refused_whatever_its_name() {
        use std::os::unix::fs::PermissionsExt as _;
        let d = tempfile::tempdir().unwrap();
        let p = made(d.path(), "tool.txt");
        std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        assert!(!is_safe_to_open(&p));
    }

    #[test]
    fn nothing_the_system_runs_is_in_the_list() {
        for run in [
            "app", "exe", "js", "py", "sh", "bat", "cmd", "ps1", "jar", "lnk", "url",
        ] {
            assert!(!ALLOWED.extensions.contains(run), "{run}");
        }
        assert!(!ALLOWED.extensions.is_empty());
    }
}
