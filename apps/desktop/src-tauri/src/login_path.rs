//! The `PATH` the engine child is given. An app opened from the Finder or a desktop menu gets the
//! system's short one, so tools installed elsewhere (by a package manager, a language runtime)
//! are missing. On macOS and Linux the user's login shell is asked for its `PATH` once, and its
//! folders are added after the ones already there. Only the engine child is given the result: the
//! shell's own git and terminals are untouched. Any failure leaves `PATH` as it is.

use std::ffi::{OsStr, OsString};
use std::sync::OnceLock;

#[cfg(unix)]
mod login_shell;

#[cfg(all(test, unix))]
#[path = "login_path_tests.rs"]
mod tests;

#[derive(Default)]
pub struct LoginPath(OnceLock<Option<OsString>>);

impl LoginPath {
    /// The `PATH` for the engine, or `None` to leave it alone. The first call asks; calls made
    /// meanwhile wait for that answer. It can take seconds, so never call it on the main thread.
    pub fn get(&self) -> Option<&OsStr> {
        self.0.get_or_init(find).as_deref()
    }
}

#[cfg(unix)]
fn find() -> Option<OsString> {
    let found = login_shell::path()?;
    login_shell::merged(&std::env::var_os("PATH")?, &found)
}

#[cfg(not(unix))]
fn find() -> Option<OsString> {
    None
}
