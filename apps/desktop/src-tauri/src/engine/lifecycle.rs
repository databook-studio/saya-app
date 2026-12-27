//! Start, send, stop and exit handling for the one engine child.
//!
//! Policy: the engine is started on demand and restarted only when the user asks. There is
//! no automatic restart, so a crash loop cannot form; the frontend shows the exit and offers
//! "Restart". On stop, drop and app exit its stdin is closed first, so it can end the commands
//! it runs, and it is killed only if it has not exited within a grace. The engine also exits on
//! its own when its stdin closes, which covers the app being killed outright.

use std::sync::Mutex;

use serde::Serialize;

use super::relay::{IncomingLine, StderrRing, frame_incoming, frame_outgoing};
use super::spawn::{ChildHandle, RawEvent};
use crate::error::AppError;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ExitInfo {
    pub code: Option<i32>,
    pub signal: Option<i32>,
    /// Set when the shell ended the session itself (`line_too_long`, `not_utf8`, `stopped`).
    pub reason: Option<String>,
}

/// Where relayed output goes. The Tauri implementation emits events; tests record.
pub trait Emitter: Send + Sync {
    fn line(&self, generation: u64, line: String);
    fn stderr(&self, generation: u64, line: String);
    fn exit(&self, generation: u64, info: ExitInfo);
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Diagnostics {
    pub running: bool,
    pub generation: u64,
    pub stderr: Vec<String>,
    pub last_exit: Option<ExitInfo>,
}

struct Running {
    generation: u64,
    child: Box<dyn ChildHandle>,
}

#[derive(Default)]
struct Inner {
    next_generation: u64,
    running: Option<Running>,
    last_exit: Option<ExitInfo>,
    ring: StderrRing,
}

impl Inner {
    /// Marks `generation` as ended. A later child that is already running is left alone.
    fn record_exit(&mut self, generation: u64, info: &ExitInfo) {
        match &self.running {
            Some(r) if r.generation == generation => self.running = None,
            Some(_) => return,
            None => {}
        }
        self.last_exit = Some(info.clone());
    }
}

#[derive(Default)]
pub struct EngineState {
    inner: Mutex<Inner>,
    /// Threads ending stopped children.
    stopping: Mutex<Vec<std::thread::JoinHandle<()>>>,
}

/// Per-child bookkeeping for the relay task.
pub struct RelayCtx {
    generation: u64,
    exit_reported: bool,
}

impl RelayCtx {
    pub fn new(generation: u64) -> Self {
        Self {
            generation,
            exit_reported: false,
        }
    }
}

impl EngineState {
    fn lock(&self) -> std::sync::MutexGuard<'_, Inner> {
        // A poisoned lock only means a relay task panicked; the data is still usable.
        self.inner.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Registers a freshly spawned child. `spawn` runs under the lock so two starts cannot race.
    pub fn start(
        &self,
        spawn: impl FnOnce() -> Result<Box<dyn ChildHandle>, AppError>,
    ) -> Result<u64, AppError> {
        let mut inner = self.lock();
        if inner.running.is_some() {
            return Err(AppError::AlreadyRunning);
        }
        let child = spawn()?;
        inner.next_generation += 1;
        let generation = inner.next_generation;
        inner.running = Some(Running { generation, child });
        inner.last_exit = None;
        inner.ring.clear();
        Ok(generation)
    }

    /// `send`, only while the engine of `generation` is the one running.
    pub fn send_to(&self, generation: u64, line: &str) -> Result<(), AppError> {
        let bytes = frame_outgoing(line)?;
        let mut inner = self.lock();
        let running = inner.running.as_mut().ok_or(AppError::NotRunning)?;
        if running.generation != generation {
            return Err(AppError::NotRunning);
        }
        running.child.write_all(&bytes).map_err(AppError::Write)
    }

    /// Writes one framed line to whichever engine is running.
    #[cfg(test)]
    pub fn send(&self, line: &str) -> Result<(), AppError> {
        let bytes = frame_outgoing(line)?;
        let mut inner = self.lock();
        let running = inner.running.as_mut().ok_or(AppError::NotRunning)?;
        running.child.write_all(&bytes).map_err(AppError::Write)
    }

    /// Stops the child if any, without blocking. Idempotent. Returns the generation stopped.
    pub fn stop(&self) -> Option<u64> {
        let running = self.lock().running.take()?;
        self.retire(running.child);
        Some(running.generation)
    }

    pub fn diagnostics(&self) -> Diagnostics {
        let inner = self.lock();
        Diagnostics {
            running: inner.running.is_some(),
            generation: inner
                .running
                .as_ref()
                .map_or(inner.next_generation, |r| r.generation),
            stderr: inner.ring.snapshot(),
            last_exit: inner.last_exit.clone(),
        }
    }
}

impl Drop for EngineState {
    fn drop(&mut self) {
        self.shutdown();
    }
}

mod process;
mod stop;

#[cfg(test)]
#[path = "lifecycle_tests.rs"]
mod tests;
