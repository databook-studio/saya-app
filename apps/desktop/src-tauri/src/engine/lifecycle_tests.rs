use std::sync::{Arc, Mutex as StdMutex};

use super::*;
use crate::engine::relay::MAX_LINE_BYTES;

#[derive(Default, Clone)]
struct Recorder {
    events: Arc<StdMutex<Vec<String>>>,
}

impl Recorder {
    fn take(&self) -> Vec<String> {
        std::mem::take(&mut self.events.lock().unwrap())
    }
}

impl Emitter for Recorder {
    fn line(&self, g: u64, line: String) {
        self.events.lock().unwrap().push(format!("line:{g}:{line}"));
    }
    fn stderr(&self, g: u64, line: String) {
        self.events
            .lock()
            .unwrap()
            .push(format!("stderr:{g}:{line}"));
    }
    fn exit(&self, g: u64, info: ExitInfo) {
        self.events.lock().unwrap().push(format!(
            "exit:{g}:{:?}:{:?}:{:?}",
            info.code, info.signal, info.reason
        ));
    }
}

#[derive(Clone, Default)]
struct FakeChild {
    written: Arc<StdMutex<Vec<u8>>>,
    killed: Arc<StdMutex<bool>>,
    fail_write: bool,
    stdin_closed: Arc<StdMutex<bool>>,
    exits_on_eof: bool,
}

impl ChildHandle for FakeChild {
    fn write_all(&mut self, bytes: &[u8]) -> Result<(), String> {
        if self.fail_write {
            return Err("broken pipe".into());
        }
        self.written.lock().unwrap().extend_from_slice(bytes);
        Ok(())
    }
    fn close_stdin(&mut self) {
        *self.stdin_closed.lock().unwrap() = true;
    }
    fn exited(&mut self) -> bool {
        self.exits_on_eof && *self.stdin_closed.lock().unwrap()
    }
    fn kill(self: Box<Self>) -> Result<(), String> {
        *self.killed.lock().unwrap() = true;
        Ok(())
    }
}

fn started(state: &EngineState, child: &FakeChild) -> u64 {
    state.start(|| Ok(Box::new(child.clone()))).unwrap()
}

#[test]
fn start_is_exclusive_and_send_needs_a_child() {
    let state = EngineState::default();
    assert_eq!(state.send("{}"), Err(AppError::NotRunning));
    let child = FakeChild::default();
    assert_eq!(started(&state, &child), 1);
    let second = state.start(|| Ok(Box::new(FakeChild::default())));
    assert_eq!(second.err(), Some(AppError::AlreadyRunning));
}

#[test]
fn a_failed_spawn_leaves_the_state_stopped() {
    let state = EngineState::default();
    let result = state.start(|| Err(AppError::Spawn("missing".into())));
    assert_eq!(result.err(), Some(AppError::Spawn("missing".into())));
    assert!(!state.diagnostics().running);
    assert_eq!(started(&state, &FakeChild::default()), 1);
}

#[test]
fn send_writes_a_terminated_line_and_maps_write_errors() {
    let state = EngineState::default();
    let child = FakeChild::default();
    started(&state, &child);
    state.send("{\"id\":1}").unwrap();
    assert_eq!(&*child.written.lock().unwrap(), b"{\"id\":1}\n");
    assert!(matches!(state.send("a\nb"), Err(AppError::InvalidLine(_))));

    let broken = EngineState::default();
    broken
        .start(|| {
            Ok(Box::new(FakeChild {
                fail_write: true,
                ..FakeChild::default()
            }))
        })
        .unwrap();
    assert_eq!(
        broken.send("{}"),
        Err(AppError::Write("broken pipe".into()))
    );
}

#[test]
fn stop_kills_once_and_allows_a_restart_with_a_new_generation() {
    let state = EngineState::default();
    let child = FakeChild::default();
    started(&state, &child);
    assert_eq!(state.stop(), Some(1));
    state.wait_stopped();
    assert!(*child.killed.lock().unwrap());
    assert_eq!(state.stop(), None);
    assert_eq!(started(&state, &FakeChild::default()), 2);
}

#[test]
fn dropping_the_state_kills_the_child() {
    let child = FakeChild::default();
    {
        let state = EngineState::default();
        started(&state, &child);
    }
    assert!(*child.killed.lock().unwrap());
}

#[test]
fn relays_lines_and_reports_a_single_exit() {
    let state = EngineState::default();
    started(&state, &FakeChild::default());
    let rec = Recorder::default();
    let mut ctx = RelayCtx::new(1);
    assert!(state.process(&mut ctx, RawEvent::Stdout(b"{\"a\":1}\n".to_vec()), &rec));
    assert!(state.process(&mut ctx, RawEvent::Stdout(b"\n".to_vec()), &rec));
    assert!(!state.process(
        &mut ctx,
        RawEvent::Exited {
            code: Some(3),
            signal: None
        },
        &rec
    ));
    assert!(!state.process(
        &mut ctx,
        RawEvent::Exited {
            code: Some(3),
            signal: None
        },
        &rec
    ));
    assert_eq!(
        rec.take(),
        vec!["line:1:{\"a\":1}", "exit:1:Some(3):None:None"]
    );
    let diag = state.diagnostics();
    assert!(!diag.running);
    assert_eq!(diag.last_exit.unwrap().code, Some(3));
    assert_eq!(state.send("{}"), Err(AppError::NotRunning));
}

#[test]
fn an_oversized_line_kills_the_child_and_reports_why() {
    let state = EngineState::default();
    let child = FakeChild::default();
    started(&state, &child);
    let rec = Recorder::default();
    let mut ctx = RelayCtx::new(1);
    let keep_going = state.process(
        &mut ctx,
        RawEvent::Stdout(vec![b'a'; MAX_LINE_BYTES + 1]),
        &rec,
    );
    assert!(!keep_going);
    state.wait_stopped();
    assert!(*child.killed.lock().unwrap());
    // The kill's own termination event must not produce a second exit.
    state.process(
        &mut ctx,
        RawEvent::Exited {
            code: None,
            signal: Some(9),
        },
        &rec,
    );
    assert_eq!(rec.take(), vec!["exit:1:None:None:Some(\"line_too_long\")"]);
}

#[test]
fn stderr_is_redacted_bounded_and_kept_for_diagnostics() {
    let state = EngineState::default();
    started(&state, &FakeChild::default());
    let rec = Recorder::default();
    let mut ctx = RelayCtx::new(1);
    state.process(
        &mut ctx,
        RawEvent::Stderr(b"API_KEY=abc123\n".to_vec()),
        &rec,
    );
    state.process(&mut ctx, RawEvent::Stderr(vec![0xff, b'x']), &rec);
    assert_eq!(rec.take()[0], "stderr:1:API_KEY=[redacted]");
    assert_eq!(state.diagnostics().stderr.len(), 2);
}

#[test]
fn output_from_a_stale_generation_is_ignored() {
    let state = EngineState::default();
    started(&state, &FakeChild::default());
    state.stop();
    started(&state, &FakeChild::default());
    let rec = Recorder::default();
    let mut stale = RelayCtx::new(1);
    state.process(&mut stale, RawEvent::Stderr(b"old\n".to_vec()), &rec);
    state.process(
        &mut stale,
        RawEvent::Exited {
            code: Some(1),
            signal: None,
        },
        &rec,
    );
    assert!(
        state.diagnostics().running,
        "the old child's exit must not stop the new one"
    );
    assert_eq!(state.diagnostics().stderr, Vec::<String>::new());
}

#[test]
fn stop_closes_stdin_and_does_not_kill_an_engine_that_then_exits() {
    let state = EngineState::default();
    let child = FakeChild {
        exits_on_eof: true,
        ..FakeChild::default()
    };
    started(&state, &child);
    state.stop();
    state.wait_stopped();
    assert!(*child.stdin_closed.lock().unwrap());
    assert!(!*child.killed.lock().unwrap());
}

#[test]
fn an_engine_that_ignores_the_closed_stdin_is_killed_after_the_grace() {
    let state = EngineState::default();
    let child = FakeChild::default();
    started(&state, &child);
    let began = std::time::Instant::now();
    state.stop();
    assert!(*child.stdin_closed.lock().unwrap());
    assert!(
        began.elapsed() < std::time::Duration::from_secs(1),
        "stop must not block the caller"
    );
    assert!(!*child.killed.lock().unwrap(), "killed without a grace");
    state.wait_stopped();
    assert!(*child.killed.lock().unwrap());
    assert!(began.elapsed() >= std::time::Duration::from_secs(2));
    assert!(began.elapsed() < std::time::Duration::from_secs(4));
}
