//! The engine as a standard process. The shell plugin's child can only close stdin by being
//! dropped, which loses the means to kill it, so the app owns the process itself.

use std::io::{BufRead, BufReader, Read, Write};
use std::process::{Child, ChildStdin, Command, ExitStatus, Stdio};
use std::sync::mpsc as sync;
use std::sync::{Arc, Mutex, MutexGuard};
use std::thread;
use std::time::Duration;

use tokio::sync::mpsc::{Receiver, Sender, channel};

use super::{ChildHandle, RawEvent};
use crate::engine::relay::MAX_LINE_BYTES;

/// Events waiting for the relay before the readers pause.
const QUEUED_EVENTS: usize = 64;
const EXIT_POLL: Duration = Duration::from_millis(100);
/// How long to wait for the last output once the engine has exited: a command it left behind
/// could hold the pipes open for good.
const DRAIN: Duration = Duration::from_millis(500);

pub struct EngineChild {
    stdin: Option<ChildStdin>,
    process: Arc<Mutex<Child>>,
}

fn lock(process: &Mutex<Child>) -> MutexGuard<'_, Child> {
    process.lock().unwrap_or_else(|p| p.into_inner())
}

impl ChildHandle for EngineChild {
    fn write_all(&mut self, bytes: &[u8]) -> Result<(), String> {
        let stdin = self.stdin.as_mut().ok_or("stdin is closed")?;
        stdin.write_all(bytes).map_err(|e| e.to_string())
    }

    fn close_stdin(&mut self) {
        self.stdin = None;
    }

    fn exited(&mut self) -> bool {
        matches!(lock(&self.process).try_wait(), Ok(Some(_)))
    }

    fn kill(self: Box<Self>) -> Result<(), String> {
        lock(&self.process).kill().map_err(|e| e.to_string())
    }
}

/// Starts the command with its three pipes and relays what it says as events, ending with
/// one `Exited`.
pub fn spawn_child(mut command: Command) -> std::io::Result<(Receiver<RawEvent>, EngineChild)> {
    command
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut process = command.spawn()?;
    let (events, rx) = channel(QUEUED_EVENTS);
    let (done, drained) = sync::channel();
    let stdin = process.stdin.take();
    if let Some(out) = process.stdout.take() {
        pump(out, events.clone(), done.clone(), RawEvent::Stdout);
    }
    if let Some(err) = process.stderr.take() {
        pump(err, events.clone(), done, RawEvent::Stderr);
    }
    let process = Arc::new(Mutex::new(process));
    watch(Arc::clone(&process), events, drained);
    Ok((rx, EngineChild { stdin, process }))
}

/// One event per line. A line over the limit arrives cut, still long enough to be refused.
fn pump(
    pipe: impl Read + Send + 'static,
    events: Sender<RawEvent>,
    done: sync::Sender<()>,
    wrap: fn(Vec<u8>) -> RawEvent,
) {
    thread::spawn(move || {
        let mut reader = BufReader::new(pipe);
        loop {
            let mut line = Vec::new();
            let limit = MAX_LINE_BYTES as u64 + 2;
            let event = match (&mut reader).take(limit).read_until(b'\n', &mut line) {
                Ok(0) => break,
                Ok(_) => wrap(line),
                Err(e) => RawEvent::Failed(e.to_string()),
            };
            let failed = matches!(event, RawEvent::Failed(_));
            if events.blocking_send(event).is_err() || failed {
                break;
            }
        }
        let _ = done.send(());
    });
}

fn watch(process: Arc<Mutex<Child>>, events: Sender<RawEvent>, drained: sync::Receiver<()>) {
    thread::spawn(move || {
        let status = loop {
            match lock(&process).try_wait() {
                Ok(Some(status)) => break Some(status),
                Ok(None) => {}
                Err(_) => break None,
            }
            thread::sleep(EXIT_POLL);
        };
        for _ in 0..2 {
            if drained.recv_timeout(DRAIN).is_err() {
                break;
            }
        }
        let _ = events.blocking_send(RawEvent::Exited {
            code: status.and_then(|s| s.code()),
            signal: status.and_then(signal_of),
        });
    });
}

#[cfg(unix)]
fn signal_of(status: ExitStatus) -> Option<i32> {
    std::os::unix::process::ExitStatusExt::signal(&status)
}

#[cfg(not(unix))]
fn signal_of(_status: ExitStatus) -> Option<i32> {
    None
}

#[cfg(all(test, unix))]
#[path = "child_tests.rs"]
mod tests;
