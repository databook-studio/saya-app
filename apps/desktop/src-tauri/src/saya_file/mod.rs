//! The three files the engine keeps outside any chat's folder that the person may open:
//! `MEMORY.md`, their `instructions.md` and their own skills' `SKILL.md`. The two folders are
//! worked out here as the engine works them out; the page names a file, never a folder.

pub mod commands;
#[cfg(test)]
mod tests;

use std::ffi::OsString;
use std::fs;
use std::io::ErrorKind;
use std::path::{Component, Path, PathBuf};

use crate::workspace::open::is_safe_to_open;

pub const NOT_ONE_OF_THEM: &str =
    "SAYA opens only MEMORY.md, instructions.md and your own skills from here";
pub const A_LINK: &str = "it is a link, and links are not opened from here";
pub const NOT_A_FILE: &str = "it is not a regular file";
const UNREADABLE: &str = "the file could not be read";

#[derive(Debug, PartialEq, Eq)]
pub enum Found {
    /// The canonical path to hand to the system.
    Present(PathBuf),
    /// In an allowed place, and not written yet.
    Missing,
}

/// The engine's data and config folders; `None` when the environment makes one relative.
pub struct Folders {
    pub data: Option<PathBuf>,
    pub config: Option<PathBuf>,
}

impl Folders {
    /// Mirrors the engine's `state_path.rs` and `config/sources.rs`. The engine inherits the
    /// app's environment, so the same variables give the same folders.
    pub fn from_env(var: impl Fn(&str) -> Option<OsString>) -> Self {
        let path = |name: &str| var(name).map(PathBuf::from);
        let data = match path("SAYA_STATE_DB") {
            Some(db) => db.parent().map(Path::to_path_buf),
            None => Some(
                path("XDG_DATA_HOME")
                    .or_else(|| path("APPDATA"))
                    .unwrap_or_else(|| {
                        let home = path("HOME").unwrap_or_else(std::env::temp_dir);
                        if cfg!(target_os = "macos") {
                            home.join("Library/Application Support")
                        } else {
                            home.join(".local/share")
                        }
                    })
                    .join("saya"),
            ),
        };
        let config = path("SAYA_CONFIG_HOME")
            .or_else(|| path("XDG_CONFIG_HOME"))
            .or_else(|| path("APPDATA"))
            .map(|root| root.join("saya"))
            .unwrap_or_else(|| {
                path("HOME")
                    .unwrap_or_else(|| ".".into())
                    .join(".config/saya")
            });
        Self {
            data: data.filter(|p| p.is_absolute()),
            config: Some(config).filter(|p| p.is_absolute()),
        }
    }

    /// Whether `path`, inside the folder `within` returns for each, names one of the three.
    fn allows(&self, path: &Path, within: impl Fn(&Path) -> Option<PathBuf>) -> bool {
        let parts = |folder: &Option<PathBuf>| -> Option<Vec<OsString>> {
            let rest = path.strip_prefix(within(folder.as_deref()?)?).ok()?;
            rest.components()
                .map(|c| match c {
                    Component::Normal(name) => Some(name.to_owned()),
                    _ => None,
                })
                .collect()
        };
        let memory = parts(&self.data).is_some_and(|p| p == ["MEMORY.md"]);
        memory
            || parts(&self.config).is_some_and(|p| match p.as_slice() {
                [file] => file == "instructions.md",
                [skills, _, file] => skills == "skills" && file == "SKILL.md",
                _ => false,
            })
    }
}

/// Whether the page's `path` is one of the three, and what is there.
pub fn check(folders: &Folders, path: &Path) -> Result<Found, &'static str> {
    if !path.is_absolute() {
        return Err(NOT_ONE_OF_THEM);
    }
    let meta = match fs::symlink_metadata(path) {
        Ok(meta) => meta,
        Err(error) if error.kind() == ErrorKind::NotFound => {
            let as_written = folders.allows(path, |f| Some(f.to_path_buf()));
            let resolved = folders.allows(path, |f| crate::os::canonical(f).ok());
            return if as_written || resolved {
                Ok(Found::Missing)
            } else {
                Err(NOT_ONE_OF_THEM)
            };
        }
        Err(_) => return Err(UNREADABLE),
    };
    if meta.is_symlink() {
        return Err(A_LINK);
    }
    // A skill's own folder and `skills` itself may not be links either.
    let skill = path.file_name().is_some_and(|n| n == "SKILL.md");
    let linked = |p: &Path| fs::symlink_metadata(p).is_ok_and(|m| m.is_symlink());
    if skill && path.ancestors().skip(1).take(2).any(linked) {
        return Err(A_LINK);
    }
    if !meta.is_file() {
        return Err(NOT_A_FILE);
    }
    let real = crate::os::canonical(path).map_err(|_| UNREADABLE)?;
    if !folders.allows(&real, |f| crate::os::canonical(f).ok()) {
        return Err(NOT_ONE_OF_THEM);
    }
    if !is_safe_to_open(&real) {
        return Err("it can be run as a program, so it is not opened from here");
    }
    Ok(Found::Present(real))
}
