//! Reads and writes the user's `Run` value.

use winreg::RegKey;
use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};

use super::State;
use super::windows::{NAME, command, state};
use crate::error::AppError;

const RUN: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

fn exe() -> Option<String> {
    std::env::current_exe().ok()?.to_str().map(str::to_string)
}

pub fn read() -> Option<State> {
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let value = user
        .open_subkey(RUN)
        .and_then(|key| key.get_value::<String, _>(NAME))
        .ok();
    let approved = user
        .open_subkey(APPROVED)
        .and_then(|key| key.get_raw_value(NAME))
        .ok();
    let approved = approved.as_ref().map(|v| v.bytes.as_ref());
    Some(state(value.as_deref(), approved, &exe()?))
}

/// Turning it on also forgets an earlier "disabled" from Task Manager: the user asked here.
pub fn write(on: bool) -> Result<(), AppError> {
    let failed = || AppError::Denied("could not change the login entry".into());
    let user = RegKey::predef(HKEY_CURRENT_USER);
    let remove = |key: &str| match user
        .open_subkey_with_flags(key, KEY_SET_VALUE)
        .and_then(|key| key.delete_value(NAME))
    {
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(failed()),
        _ => Ok(()),
    };
    if !on {
        remove(RUN)?;
        return remove(APPROVED);
    }
    let line = exe().and_then(|exe| command(&exe)).ok_or_else(failed)?;
    let (run, _) = user.create_subkey(RUN).map_err(|_| failed())?;
    run.set_value(NAME, &line).map_err(|_| failed())?;
    remove(APPROVED)
}
