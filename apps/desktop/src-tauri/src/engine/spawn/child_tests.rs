use std::time::Instant;

use super::*;

fn sh(script: &str) -> (Receiver<RawEvent>, EngineChild) {
    let mut command = Command::new("/bin/sh");
    command.args(["-c", script]);
    spawn_child(command).unwrap()
}

fn rest(rx: &mut Receiver<RawEvent>) -> Vec<RawEvent> {
    std::iter::from_fn(|| rx.blocking_recv()).collect()
}

#[test]
fn closing_stdin_lets_the_process_finish_its_own_work() {
    let (mut rx, mut child) = sh("echo ready; cat >/dev/null; echo tidied >&2");
    assert_eq!(
        rx.blocking_recv(),
        Some(RawEvent::Stdout(b"ready\n".into()))
    );
    assert!(!child.exited());
    child.close_stdin();
    assert_eq!(
        rest(&mut rx),
        vec![
            RawEvent::Stderr(b"tidied\n".into()),
            RawEvent::Exited {
                code: Some(0),
                signal: None
            }
        ]
    );
    assert!(child.exited());
    assert!(child.write_all(b"late\n").is_err());
}

#[test]
fn a_process_that_ignores_the_closed_stdin_can_still_be_killed() {
    let (mut rx, mut child) = sh("exec /bin/sleep 30");
    child.close_stdin();
    assert!(!child.exited());
    let began = Instant::now();
    Box::new(child).kill().unwrap();
    assert_eq!(
        rest(&mut rx),
        vec![RawEvent::Exited {
            code: None,
            signal: Some(9)
        }]
    );
    assert!(began.elapsed() < Duration::from_secs(5));
}
