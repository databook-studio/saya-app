#[cfg(unix)]
use std::collections::HashMap;
#[cfg(unix)]
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};

use super::*;

struct Fixture {
    _root: tempfile::TempDir,
    root: PathBuf,
    folders: Folders,
}

impl Fixture {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let root = crate::os::canonical(dir.path()).unwrap();
        let folders = Folders {
            data: Some(root.join("data/saya")),
            config: Some(root.join("config/saya")),
        };
        fs::create_dir_all(root.join("data/saya")).unwrap();
        fs::create_dir_all(root.join("config/saya/skills/tidy")).unwrap();
        Self {
            _root: dir,
            root,
            folders,
        }
    }

    fn write(&self, rel: &str) -> PathBuf {
        let path = self.root.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, "x").unwrap();
        path
    }

    fn check(&self, path: &Path) -> Result<Found, &'static str> {
        check(&self.folders, path)
    }
}

#[test]
fn the_three_files_are_found() {
    let f = Fixture::new();
    for rel in [
        "data/saya/MEMORY.md",
        "config/saya/instructions.md",
        "config/saya/skills/tidy/SKILL.md",
    ] {
        let path = f.write(rel);
        let real = crate::os::canonical(&path).unwrap();
        assert_eq!(f.check(&path), Ok(Found::Present(real)), "{rel}");
    }
}

#[test]
fn every_other_file_is_refused() {
    let f = Fixture::new();
    for rel in [
        "data/saya/state.sqlite3",
        "data/saya/instructions.md",
        "data/saya/sub/MEMORY.md",
        "config/saya/MEMORY.md",
        "config/saya/config.toml",
        "config/saya/skills/SKILL.md",
        "config/saya/skills/tidy/notes.md",
        "config/saya/skills/tidy/deeper/SKILL.md",
        "elsewhere/MEMORY.md",
    ] {
        let path = f.write(rel);
        assert_eq!(f.check(&path), Err(NOT_ONE_OF_THEM), "{rel}");
    }
}

#[test]
fn dot_dot_is_judged_by_where_it_lands() {
    let f = Fixture::new();
    f.write("config/saya/config.toml");
    let path = f.root.join("config/saya/skills/tidy/../../config.toml");
    assert_eq!(f.check(&path), Err(NOT_ONE_OF_THEM));
}

#[test]
fn a_folder_and_a_relative_path_are_refused() {
    let f = Fixture::new();
    fs::create_dir_all(f.root.join("data/saya/MEMORY.md")).unwrap();
    assert_eq!(
        f.check(&f.root.join("data/saya/MEMORY.md")),
        Err(NOT_A_FILE)
    );
    assert_eq!(f.check(Path::new("MEMORY.md")), Err(NOT_ONE_OF_THEM));
}

#[test]
fn a_file_not_written_yet_is_missing_only_in_its_own_place() {
    let f = Fixture::new();
    for rel in [
        "data/saya/MEMORY.md",
        "config/saya/instructions.md",
        "config/saya/skills/new/SKILL.md",
    ] {
        assert_eq!(f.check(&f.root.join(rel)), Ok(Found::Missing), "{rel}");
    }
    for rel in [
        "data/saya/other.md",
        "elsewhere/MEMORY.md",
        "data/saya/../MEMORY.md",
    ] {
        assert_eq!(f.check(&f.root.join(rel)), Err(NOT_ONE_OF_THEM), "{rel}");
    }
}

#[cfg(unix)]
#[test]
fn links_are_refused_wherever_they_point() {
    use std::os::unix::fs::symlink;
    let f = Fixture::new();
    let secret = f.write("elsewhere/secret.md");
    let memory = f.root.join("data/saya/MEMORY.md");
    symlink(&secret, &memory).unwrap();
    assert_eq!(f.check(&memory), Err(A_LINK));

    // A linked skill folder, and a linked `skills` folder.
    f.write("elsewhere/skill/SKILL.md");
    let linked = f.root.join("config/saya/skills/linked");
    symlink(f.root.join("elsewhere/skill"), &linked).unwrap();
    assert_eq!(f.check(&linked.join("SKILL.md")), Err(A_LINK));

    let other = f.write("config/saya/skills/tidy/SKILL.md");
    let alias = f.root.join("config/saya/skills/alias");
    symlink(other.parent().unwrap(), &alias).unwrap();
    assert_eq!(f.check(&alias.join("SKILL.md")), Err(A_LINK));
}

#[cfg(unix)]
#[test]
fn an_executable_file_is_refused() {
    use std::os::unix::fs::PermissionsExt as _;
    let f = Fixture::new();
    let path = f.write("data/saya/MEMORY.md");
    fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
    assert!(f.check(&path).is_err());
}

#[cfg(unix)]
fn folders(pairs: &[(&str, &str)]) -> Folders {
    let env: HashMap<&str, OsString> = pairs.iter().map(|(k, v)| (*k, v.into())).collect();
    Folders::from_env(|name| env.get(name).cloned())
}

/// The engine's own order: `state_path.rs` and `config/sources.rs`.
#[cfg(unix)]
#[test]
fn folders_follow_the_engines_rules() {
    let at = |path: &str| Some(PathBuf::from(path));
    let home = folders(&[("HOME", "/h")]);
    let share = if cfg!(target_os = "macos") {
        "/h/Library/Application Support/saya"
    } else {
        "/h/.local/share/saya"
    };
    assert_eq!(home.data, at(share));
    assert_eq!(home.config, at("/h/.config/saya"));

    let windows = folders(&[("APPDATA", "/a"), ("HOME", "/h")]);
    assert_eq!(
        (windows.data, windows.config),
        (at("/a/saya"), at("/a/saya"))
    );

    let xdg = folders(&[
        ("XDG_DATA_HOME", "/d"),
        ("XDG_CONFIG_HOME", "/c"),
        ("APPDATA", "/a"),
    ]);
    assert_eq!((xdg.data, xdg.config), (at("/d/saya"), at("/c/saya")));

    let own = folders(&[
        ("SAYA_STATE_DB", "/s/state.db"),
        ("SAYA_CONFIG_HOME", "/o"),
        ("XDG_CONFIG_HOME", "/c"),
    ]);
    assert_eq!((own.data, own.config), (at("/s"), at("/o/saya")));

    // A relative folder depends on where the engine was started, which is not known here.
    let relative = folders(&[("XDG_DATA_HOME", "rel"), ("SAYA_CONFIG_HOME", "")]);
    assert_eq!((relative.data, relative.config), (None, None));
}
