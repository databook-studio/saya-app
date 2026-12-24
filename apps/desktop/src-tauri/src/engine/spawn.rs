//! How the sidecar is started: a fixed argv, a path Tauri resolves, nothing from the frontend.

use tauri::{AppHandle, Runtime};
use tauri_plugin_shell::ShellExt;
use tokio::sync::mpsc::Receiver;

use crate::error::AppError;

pub(super) mod child;

/// The `externalBin` entry in `tauri.conf.json` is `binaries/saya-engine`; Tauri resolves the
/// per-target file next to the app executable. No `PATH` lookup, no user-supplied path.
pub const SIDECAR_NAME: &str = "saya-engine";

/// The only argument the engine is ever started with. The frontend cannot add to it.
pub const ENGINE_ARGS: [&str; 1] = ["acp"];

/// Where the sidecar sits: next to the app executable, as Tauri resolves it. For display only;
/// nothing is launched from this path.
pub fn sidecar_path(app_exe: &std::path::Path) -> Option<std::path::PathBuf> {
    let name = if cfg!(windows) {
        format!("{SIDECAR_NAME}.exe")
    } else {
        SIDECAR_NAME.to_owned()
    };
    Some(app_exe.parent()?.join(name))
}

/// A running child as the lifecycle sees it: a place to write and a way to stop it.
pub trait ChildHandle: Send {
    fn write_all(&mut self, bytes: &[u8]) -> Result<(), String>;
    /// Closes the engine's stdin: its signal to stop what it runs and exit.
    fn close_stdin(&mut self);
    /// True once the process has ended.
    fn exited(&mut self) -> bool;
    fn kill(self: Box<Self>) -> Result<(), String>;
}

/// What the child produced.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RawEvent {
    Stdout(Vec<u8>),
    Stderr(Vec<u8>),
    Failed(String),
    Exited {
        code: Option<i32>,
        signal: Option<i32>,
    },
}

/// Starts `saya acp`. The environment is inherited so the engine reads the user's own
/// config and keys; the app never reads or passes them. `path`, when the login shell gave more
/// folders (see `login_path`), is the engine's `PATH` instead of the app's.
pub fn spawn_engine<R: Runtime>(
    app: &AppHandle<R>,
    path: Option<std::ffi::OsString>,
) -> Result<(Receiver<RawEvent>, Box<dyn ChildHandle>), AppError> {
    let mut command = app
        .shell()
        .sidecar(SIDECAR_NAME)
        .map_err(|e| AppError::Spawn(e.to_string()))?
        .args(ENGINE_ARGS);
    if let Some(path) = path {
        command = command.env("PATH", path);
    }
    // The plugin resolves the sidecar's path (and hides its console on Windows).
    let (rx, child) =
        child::spawn_child(command.into()).map_err(|e| AppError::Spawn(e.to_string()))?;
    Ok((rx, Box::new(child)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn argv_is_fixed_to_acp() {
        assert_eq!(ENGINE_ARGS, ["acp"]);
        // Not `saya`: the command-line tool has that name, and `SAYA.exe` differs only in case.
        assert_eq!(SIDECAR_NAME, "saya-engine");
    }

    #[test]
    fn the_sidecar_is_named_next_to_the_app_executable() {
        let exe = std::path::Path::new("/Apps/SAYA.app/Contents/MacOS/saya-desktop");
        let path = sidecar_path(exe).unwrap();
        assert_eq!(path.parent(), exe.parent());
        assert!(
            path.file_name()
                .unwrap()
                .to_string_lossy()
                .starts_with("saya-engine")
        );
        assert_eq!(sidecar_path(std::path::Path::new("/")), None);
    }

    #[test]
    fn config_scopes_the_sidecar_to_the_single_binary() {
        let conf = include_str!("../../tauri.conf.json");
        let value: serde_json::Value = serde_json::from_str(conf).unwrap();
        assert_eq!(
            value["bundle"]["externalBin"],
            serde_json::json!(["binaries/saya-engine"])
        );
    }
}
