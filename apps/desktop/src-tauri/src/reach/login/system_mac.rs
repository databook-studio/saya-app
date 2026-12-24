//! Reads and writes the launch agent. It is not loaded now: macOS does that at the next login,
//! so turning this on starts nothing.

use std::path::{Path, PathBuf};

use objc2::runtime::AnyClass;
use objc2_foundation::{NSString, NSURL};
use objc2_service_management::{SMAppService, SMAppServiceStatus};

use super::State;
use super::mac::{LABEL, plist, state, temporary_place};
use crate::error::AppError;

fn agents() -> Option<PathBuf> {
    Some(dirs::home_dir()?.join("Library/LaunchAgents"))
}

fn exe() -> Option<String> {
    std::env::current_exe().ok()?.to_str().map(str::to_string)
}

/// Whether the user switched the agent off under Login Items. macOS 13 and later can say.
fn blocked(file: &Path) -> bool {
    let Some(path) = file.to_str() else {
        return false;
    };
    if AnyClass::get(c"SMAppService").is_none() {
        return false;
    }
    let url = NSURL::fileURLWithPath(&NSString::from_str(path));
    // SAFETY: a class method that only reads the status of the file the URL names, called
    // with a valid URL after checking that the class exists on this system.
    let status = unsafe { SMAppService::statusForLegacyURL(&url) };
    status == SMAppServiceStatus::RequiresApproval
}

/// `None` where an entry would not work: see [`temporary_place`].
pub fn read() -> Option<State> {
    read_in(&agents()?, &exe()?)
}

pub fn write(on: bool) -> Result<(), AppError> {
    let folder = agents().ok_or_else(failed)?;
    write_in(&folder, &exe().ok_or_else(failed)?, on)
}

fn failed() -> AppError {
    AppError::Denied("could not change the login item".into())
}

fn read_in(folder: &Path, exe: &str) -> Option<State> {
    if temporary_place(exe) {
        return None;
    }
    let file = folder.join(format!("{LABEL}.plist"));
    let content = std::fs::read_to_string(&file).ok();
    let blocked = content.is_some() && blocked(&file);
    Some(state(content.as_deref(), exe, blocked))
}

fn write_in(folder: &Path, exe: &str, on: bool) -> Result<(), AppError> {
    let file = folder.join(format!("{LABEL}.plist"));
    if !on {
        return match std::fs::remove_file(file) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(failed()),
            _ => Ok(()),
        };
    }
    let text = (!temporary_place(exe))
        .then(|| plist(exe))
        .flatten()
        .ok_or_else(failed)?;
    std::fs::create_dir_all(folder)
        .and_then(|()| std::fs::write(&file, text))
        .map_err(|_| failed())
}

#[cfg(test)]
mod tests {
    use super::*;

    const EXE: &str = "/Applications/SAYA.app/Contents/MacOS/saya-desktop";

    #[test]
    fn writes_the_agent_reads_it_back_and_removes_it() {
        let home = tempfile::tempdir().unwrap();
        let folder = home.path().join("Library/LaunchAgents");
        assert_eq!(read_in(&folder, EXE), Some(State::Off));
        write_in(&folder, EXE, true).unwrap();
        assert_eq!(read_in(&folder, EXE), Some(State::On));
        let file = folder.join(format!("{LABEL}.plist"));
        let checked = std::process::Command::new("/usr/bin/plutil")
            .args(["-lint", "-s"])
            .arg(&file)
            .status()
            .unwrap();
        assert!(checked.success(), "macOS must be able to read it");
        write_in(&folder, EXE, false).unwrap();
        write_in(&folder, EXE, false).unwrap();
        assert!(!file.exists());
    }

    #[test]
    fn writes_nothing_for_a_copy_run_from_a_disk_image() {
        let home = tempfile::tempdir().unwrap();
        let exe = "/Volumes/SAYA/SAYA.app/Contents/MacOS/saya-desktop";
        assert!(write_in(home.path(), exe, true).is_err());
        assert_eq!(read_in(home.path(), exe), None);
        assert_eq!(std::fs::read_dir(home.path()).unwrap().count(), 0);
    }
}
