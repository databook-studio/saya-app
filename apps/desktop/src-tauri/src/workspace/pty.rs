//! Terminal tabs: real PTYs running the user's login shell. The webview can send keystroke
//! bytes and a size to an id this module issued; it never chooses the program or arguments.
//! The engine does not drive these.

use std::collections::HashMap;
use std::io::{Read as _, Write as _};
use std::path::Path;
use std::sync::{Arc, Mutex};

use portable_pty::{CommandBuilder, MasterPty, PtySize, native_pty_system};

use super::processes;
use crate::error::AppError;

pub const MAX_TABS: usize = 8;
pub const MAX_WRITE: usize = 64 * 1024;
const MAX_DIM: u16 = 500;

/// Receives what a tab produced. Implemented over Tauri events in `commands`.
pub trait Sink: Send + Sync + 'static {
    fn data(&self, id: &str, text: String);
    fn exit(&self, id: &str);
}

struct Tab {
    master: Box<dyn MasterPty + Send>,
    writer: Box<dyn std::io::Write + Send>,
    killer: Box<dyn portable_pty::ChildKiller + Send + Sync>,
    /// The shell's process id, to tell a program it runs from the shell itself.
    shell: Option<u32>,
}

#[derive(Default)]
pub struct Terminals {
    tabs: Mutex<HashMap<String, Tab>>,
    next: Mutex<u64>,
}

/// The shell to run: `$SHELL` when it is an absolute path to a file, else a platform default.
pub fn login_shell() -> String {
    std::env::var("SHELL")
        .ok()
        .filter(|s| Path::new(s).is_absolute() && Path::new(s).is_file())
        .unwrap_or_else(|| {
            if cfg!(windows) {
                let root = std::env::var("SystemRoot").ok();
                windows_shell(root.as_deref(), |p| p.is_file())
            } else {
                "/bin/sh".into()
            }
        })
}

/// The shell on Windows: PowerShell, which is what Windows itself opens, else the old prompt.
#[cfg_attr(not(windows), allow(dead_code))]
pub fn windows_shell(system_root: Option<&str>, exists: impl Fn(&Path) -> bool) -> String {
    system_root
        .map(|root| format!(r"{root}\System32\WindowsPowerShell\v1.0\powershell.exe"))
        .filter(|path| exists(Path::new(path)))
        .unwrap_or_else(|| "cmd.exe".into())
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize {
        rows: rows.clamp(1, MAX_DIM),
        cols: cols.clamp(1, MAX_DIM),
        pixel_width: 0,
        pixel_height: 0,
    }
}

/// Length of the longest prefix of `bytes` that is whole UTF-8 (a split tail stays pending).
pub fn utf8_prefix(bytes: &[u8]) -> usize {
    match std::str::from_utf8(bytes) {
        Ok(_) => bytes.len(),
        Err(e) if e.error_len().is_none() => e.valid_up_to(),
        Err(_) => bytes.len(), // invalid bytes inside: pass them on, lossy
    }
}

impl Terminals {
    pub fn open(
        self: &Arc<Self>,
        cwd: &Path,
        cols: u16,
        rows: u16,
        shell: &str,
        sink: Arc<dyn Sink>,
    ) -> Result<String, AppError> {
        let fail =
            |what: &str| AppError::Workspace(format!("could not start the terminal: {what}"));
        if self.tabs.lock().map_err(|_| fail("state"))?.len() >= MAX_TABS {
            return Err(AppError::Workspace("too many terminal tabs".into()));
        }
        let pair = native_pty_system()
            .openpty(size(cols, rows))
            .map_err(|_| fail("pty"))?;
        let mut cmd = CommandBuilder::new(shell);
        if !cfg!(windows) {
            cmd.arg("-l");
        }
        cmd.cwd(cwd);
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        let child = pair.slave.spawn_command(cmd).map_err(|_| fail("shell"))?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(|_| fail("reader"))?;
        let writer = pair.master.take_writer().map_err(|_| fail("writer"))?;
        let id = {
            let mut n = self.next.lock().map_err(|_| fail("state"))?;
            *n += 1;
            format!("pty-{n}")
        };
        let killer = child.clone_killer();
        let shell = child.process_id();
        self.tabs.lock().map_err(|_| fail("state"))?.insert(
            id.clone(),
            Tab {
                master: pair.master,
                writer,
                killer,
                shell,
            },
        );
        let (tabs, tab_id) = (Arc::clone(self), id.clone());
        // A Windows pseudo console keeps its output open after the shell has gone: closing it
        // (dropping the tab) is what ends the read below, so the exit is waited for apart.
        #[cfg(windows)]
        let waited = {
            let (tabs, tab_id) = (Arc::clone(self), id.clone());
            std::thread::spawn(move || {
                let mut child = child;
                let _ = child.wait();
                tabs.remove(&tab_id);
            });
            None::<Box<dyn portable_pty::Child + Send + Sync>>
        };
        #[cfg(not(windows))]
        let waited = Some(child);
        std::thread::spawn(move || {
            let (mut buf, mut pending) = ([0u8; 8192], Vec::<u8>::new());
            while let Ok(n) = reader.read(&mut buf) {
                if n == 0 {
                    break;
                }
                pending.extend_from_slice(&buf[..n]);
                let whole = utf8_prefix(&pending);
                if whole > 0 {
                    let rest = pending.split_off(whole);
                    let text = String::from_utf8_lossy(&pending).into_owned();
                    pending = rest;
                    sink.data(&tab_id, text);
                }
            }
            if let Some(mut child) = waited {
                let _ = child.wait();
            }
            tabs.remove(&tab_id);
            sink.exit(&tab_id);
        });
        Ok(id)
    }

    fn remove(&self, id: &str) -> Option<Tab> {
        self.tabs.lock().ok()?.remove(id)
    }

    pub fn write(&self, id: &str, data: &str) -> Result<(), AppError> {
        if data.len() > MAX_WRITE {
            return Err(AppError::Workspace("input too large".into()));
        }
        let mut tabs = self
            .tabs
            .lock()
            .map_err(|_| AppError::Workspace("state".into()))?;
        let tab = tabs
            .get_mut(id)
            .ok_or_else(|| AppError::NotFound("no such terminal".into()))?;
        tab.writer
            .write_all(data.as_bytes())
            .and_then(|_| tab.writer.flush())
            .map_err(|_| AppError::Workspace("terminal closed".into()))
    }

    pub fn resize(&self, id: &str, cols: u16, rows: u16) -> Result<(), AppError> {
        let tabs = self
            .tabs
            .lock()
            .map_err(|_| AppError::Workspace("state".into()))?;
        let tab = tabs
            .get(id)
            .ok_or_else(|| AppError::NotFound("no such terminal".into()))?;
        tab.master
            .resize(size(cols, rows))
            .map_err(|_| AppError::Workspace("could not resize".into()))
    }

    /// Kills the shell and releases the PTY. Unknown ids are a no-op.
    pub fn close(&self, id: &str) {
        if let Some(mut tab) = self.remove(id) {
            let _ = tab.killer.kill();
        }
    }

    pub fn close_all(&self) {
        let ids: Vec<String> = self
            .tabs
            .lock()
            .map(|t| t.keys().cloned().collect())
            .unwrap_or_default();
        ids.iter().for_each(|id| self.close(id));
    }

    /// How many tabs have a program running; a shell waiting at its prompt has none.
    pub fn running_programs(&self) -> usize {
        self.tabs.lock().map_or(0, |tabs| {
            processes::running(tabs.values().map(|tab| (&*tab.master as _, tab.shell)))
        })
    }

    #[cfg(all(test, unix))]
    pub fn len(&self) -> usize {
        self.tabs.lock().map_or(0, |t| t.len())
    }
}

#[cfg(all(test, unix))]
#[path = "pty_tests.rs"]
mod tests;
