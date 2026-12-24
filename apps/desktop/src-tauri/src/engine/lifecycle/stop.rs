//! Ending a child politely: close its stdin so it can stop what it runs, then kill it if it
//! has not exited within the grace.

use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use super::*;

/// How long the engine has to exit on its own after its stdin closed.
pub(super) const STOP_GRACE: Duration = Duration::from_secs(2);
const POLL: Duration = Duration::from_millis(20);

impl EngineState {
    /// Closes the child's stdin now and leaves the wait (and the kill) to another thread, so
    /// the caller is never blocked.
    pub(super) fn retire(&self, mut child: Box<dyn ChildHandle>) {
        child.close_stdin();
        let reaper = thread::spawn(move || reap(child));
        let mut stopping = self.stopping();
        stopping.retain(|r| !r.is_finished());
        stopping.push(reaper);
    }

    /// Waits until every stopped child has ended. Bounded by the stop grace.
    pub fn wait_stopped(&self) {
        // Held while joining, so a second caller cannot return before the children ended.
        let mut stopping = self.stopping();
        for reaper in stopping.drain(..) {
            let _ = reaper.join();
        }
    }

    /// Stops the engine and waits for it: for app exit.
    pub fn shutdown(&self) {
        self.stop();
        self.wait_stopped();
    }

    fn stopping(&self) -> std::sync::MutexGuard<'_, Vec<JoinHandle<()>>> {
        self.stopping.lock().unwrap_or_else(|p| p.into_inner())
    }
}

fn reap(mut child: Box<dyn ChildHandle>) {
    let deadline = Instant::now() + STOP_GRACE;
    while Instant::now() < deadline {
        if child.exited() {
            return;
        }
        thread::sleep(POLL);
    }
    // Failure means it ended between the last look and now.
    let _ = child.kill();
}
