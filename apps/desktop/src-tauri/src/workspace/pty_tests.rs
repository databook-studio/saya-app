use super::*;
use std::sync::mpsc;
use std::time::{Duration, Instant};

struct Collect(Mutex<mpsc::Sender<(String, Option<String>)>>);
impl Sink for Collect {
    fn data(&self, id: &str, text: String) {
        let _ = self.0.lock().unwrap().send((id.into(), Some(text)));
    }
    fn exit(&self, id: &str) {
        let _ = self.0.lock().unwrap().send((id.into(), None));
    }
}

type Started = (
    Arc<Terminals>,
    mpsc::Receiver<(String, Option<String>)>,
    String,
    tempfile::TempDir,
);

fn start() -> Started {
    let (tx, rx) = mpsc::channel();
    let dir = tempfile::tempdir().unwrap();
    let terms = Arc::new(Terminals::default());
    let id = terms
        .open(
            dir.path(),
            80,
            24,
            "/bin/sh",
            Arc::new(Collect(Mutex::new(tx))),
        )
        .unwrap();
    (terms, rx, id, dir)
}

fn until(rx: &mpsc::Receiver<(String, Option<String>)>, seen: impl Fn(&str) -> bool) -> bool {
    let (end, mut all) = (Instant::now() + Duration::from_secs(10), String::new());
    while Instant::now() < end {
        if let Ok((_, Some(t))) = rx.recv_timeout(Duration::from_millis(200)) {
            all.push_str(&t);
            if seen(&all) {
                return true;
            }
        }
    }
    false
}

#[test]
fn runs_in_the_folder_echoes_input_and_resizes() {
    let (terms, rx, id, dir) = start();
    terms.write(&id, "pwd; echo marker$((6*7))\n").unwrap();
    let name = dir
        .path()
        .file_name()
        .unwrap()
        .to_string_lossy()
        .into_owned();
    assert!(until(&rx, |s| s.contains(&name) && s.contains("marker42")));
    terms.resize(&id, 100, 30).unwrap();
    terms.resize(&id, 0, 9999).unwrap();
    terms.close(&id);
}

#[test]
fn close_kills_the_shell_and_forgets_the_id() {
    let (terms, rx, id, _dir) = start();
    assert_eq!(terms.len(), 1);
    terms.close(&id);
    assert_eq!(terms.len(), 0);
    assert!(terms.write(&id, "x").is_err());
    let end = Instant::now() + Duration::from_secs(10);
    let mut exited = false;
    while Instant::now() < end && !exited {
        exited = matches!(rx.recv_timeout(Duration::from_millis(200)), Ok((_, None)));
    }
    assert!(exited, "the reader reports the exit");
}

#[test]
fn a_shell_that_exits_removes_its_tab_and_ids_are_not_guessable_across_tabs() {
    let (terms, rx, id, _dir) = start();
    terms.write(&id, "exit\n").unwrap();
    let end = Instant::now() + Duration::from_secs(10);
    while terms.len() > 0 && Instant::now() < end {
        let _ = rx.recv_timeout(Duration::from_millis(100));
    }
    assert_eq!(terms.len(), 0);
    assert!(terms.resize("pty-999", 10, 10).is_err());
}

#[test]
fn close_all_and_limits() {
    let (terms, _rx, _id, dir) = start();
    let (tx, _r) = mpsc::channel();
    let sink: Arc<dyn Sink> = Arc::new(Collect(Mutex::new(tx)));
    for _ in 1..MAX_TABS {
        terms
            .open(dir.path(), 80, 24, "/bin/sh", Arc::clone(&sink))
            .unwrap();
    }
    assert!(terms.open(dir.path(), 80, 24, "/bin/sh", sink).is_err());
    assert!(terms.write("pty-1", &"x".repeat(MAX_WRITE + 1)).is_err());
    terms.close_all();
    assert_eq!(terms.len(), 0);
}

#[test]
fn split_utf8_tails_wait_for_the_rest() {
    let s = "é".as_bytes();
    assert_eq!(utf8_prefix(&s[..1]), 0);
    assert_eq!(utf8_prefix(b"ab\xc3"), 2);
    assert_eq!(utf8_prefix("héé".as_bytes()), 5);
    assert_eq!(utf8_prefix(b"a\xffb"), 3);
}

#[test]
fn the_shell_is_absolute_and_never_chosen_by_the_caller() {
    assert!(Path::new(&login_shell()).is_absolute() || cfg!(windows));
}

#[test]
fn on_windows_the_shell_is_powershell_when_it_is_there() {
    let found = windows_shell(Some(r"C:\Windows"), |_| true);
    assert!(found.starts_with(r"C:\Windows"), "{found}");
    assert!(found.ends_with("powershell.exe"), "{found}");
    assert_eq!(windows_shell(Some(r"C:\Windows"), |_| false), "cmd.exe");
    assert_eq!(windows_shell(None, |_| true), "cmd.exe");
}

fn running(terms: &Terminals, count: usize) -> bool {
    let end = Instant::now() + Duration::from_secs(10);
    while Instant::now() < end {
        if terms.running_programs() == count {
            return true;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
    false
}

#[test]
fn an_idle_shell_runs_no_program_and_a_started_one_is_counted() {
    let (terms, rx, id, _dir) = start();
    terms.write(&id, "echo ready$((1+1))\n").unwrap();
    assert!(until(&rx, |all| all.contains("ready2")));
    assert!(running(&terms, 0), "a shell at its prompt");
    terms.write(&id, "sleep 30\n").unwrap();
    assert!(running(&terms, 1), "a program in the terminal");
    terms.close_all();
    assert_eq!(terms.running_programs(), 0);
}
