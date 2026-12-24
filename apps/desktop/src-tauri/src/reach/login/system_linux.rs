//! Reads and writes the autostart desktop entry.

use std::path::{Path, PathBuf};

use super::State;
use super::linux::{entry, state};
use crate::error::AppError;

fn autostart() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("autostart"))
}

const NAME: &str = "com.databookstudio.saya.desktop";

/// An AppImage runs from a mount that changes; the file the user started does not.
fn exe() -> Option<String> {
    let image = std::env::var("APPIMAGE").ok().filter(|v| !v.is_empty());
    image.or_else(|| std::env::current_exe().ok()?.to_str().map(str::to_string))
}

pub fn read() -> Option<State> {
    Some(read_in(&autostart()?, &exe()?))
}

pub fn write(on: bool) -> Result<(), AppError> {
    let folder = autostart().ok_or_else(failed)?;
    write_in(&folder, &exe().ok_or_else(failed)?, on)
}

fn failed() -> AppError {
    AppError::Denied("could not change the login entry".into())
}

fn read_in(folder: &Path, exe: &str) -> State {
    let content = std::fs::read_to_string(folder.join(NAME)).ok();
    state(content.as_deref(), exe)
}

fn write_in(folder: &Path, exe: &str, on: bool) -> Result<(), AppError> {
    let file = folder.join(NAME);
    if !on {
        return match std::fs::remove_file(file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(failed()),
            _ => Ok(()),
        };
    }
    let text = entry(exe).ok_or_else(failed)?;
    std::fs::create_dir_all(folder)
        .and_then(|()| std::fs::write(&file, text))
        .map_err(|_| failed())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn writes_the_entry_reads_it_back_and_removes_it() {
        let config = tempfile::tempdir().unwrap();
        let folder = config.path().join("autostart");
        assert_eq!(read_in(&folder, "/opt/saya"), State::Off);
        write_in(&folder, "/opt/saya", true).unwrap();
        assert_eq!(read_in(&folder, "/opt/saya"), State::On);
        write_in(&folder, "/opt/saya", false).unwrap();
        write_in(&folder, "/opt/saya", false).unwrap();
        assert!(!folder.join(NAME).exists());
    }
}
