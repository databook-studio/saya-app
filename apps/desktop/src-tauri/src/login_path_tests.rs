use std::ffi::OsStr;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use super::login_shell::{ask, merged, shell_of};

const QUICK: Duration = Duration::from_secs(2);

/// A fake shell: a script `/bin/sh` reads, given the flags and the command a real one would be
/// (`$4` is the command).
fn fake(body: &str, limit: Duration) -> Option<String> {
    let dir = tempfile::tempdir().unwrap();
    let script = dir.path().join("shell");
    std::fs::write(&script, body).unwrap();
    ask(Path::new("/bin/sh"), &[script.as_os_str()], limit)
}

#[test]
fn the_answer_is_read_from_between_the_marks_whatever_start_files_print() {
    let body = "echo welcome; echo trouble >&2; export PATH=/a:/b; eval \"$4\"; echo goodbye";
    assert_eq!(fake(body, QUICK).as_deref(), Some("/a:/b"));
}

#[test]
fn a_shell_that_hangs_is_given_up_on_and_its_group_is_killed() {
    let dir = tempfile::tempdir().unwrap();
    let pid = dir.path().join("pid");
    let body = format!("/bin/sleep 30 & echo $! > '{}'; wait", pid.display());
    let start = Instant::now();
    assert_eq!(fake(&body, Duration::from_millis(500)), None);
    assert!(start.elapsed() < Duration::from_secs(10));
    let child = std::fs::read_to_string(&pid).unwrap();
    let alive = || {
        std::process::Command::new("/bin/kill")
            .args(["-0", child.trim()])
            .stderr(std::process::Stdio::null())
            .status()
            .unwrap()
            .success()
    };
    let deadline = Instant::now() + Duration::from_secs(5);
    while alive() && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(20));
    }
    assert!(!alive(), "the shell's child outlived it");
}

#[test]
fn a_flood_a_failure_and_no_answer_are_all_nothing() {
    let start = Instant::now();
    assert_eq!(fake("/usr/bin/yes", Duration::from_secs(20)), None);
    assert!(start.elapsed() < Duration::from_secs(10), "bounded by size");
    assert_eq!(fake("eval \"$4\"; exit 3", QUICK), None);
    assert_eq!(fake("echo no marks here", QUICK), None);
    assert_eq!(ask(Path::new("/no/such/shell"), &[], QUICK), None);
}

#[test]
fn something_left_running_by_a_start_file_does_not_hold_the_answer() {
    let body = "/bin/sleep 30 & export PATH=/a; eval \"$4\"";
    let start = Instant::now();
    assert_eq!(fake(body, Duration::from_secs(8)).as_deref(), Some("/a"));
    assert!(start.elapsed() < Duration::from_secs(10));
}

#[test]
fn only_new_absolute_folders_that_exist_are_added_after_the_ones_there() {
    let dir = tempfile::tempdir().unwrap();
    let tool = dir.path().to_str().unwrap();
    let out = merged(
        OsStr::new("/usr/bin:/bin"),
        &format!("{tool}:/bin:relative:.:/no/such:{tool}"),
    )
    .expect("one folder is new");
    let folders: Vec<PathBuf> = std::env::split_paths(&out).collect();
    assert_eq!(
        folders,
        [Path::new("/usr/bin"), Path::new("/bin"), dir.path()]
    );
    assert_eq!(merged(OsStr::new("/usr/bin"), "/usr/bin:nothing"), None);
}

#[test]
fn the_shell_is_read_from_either_account_record() {
    assert_eq!(shell_of("UserShell: /bin/sh\n"), Some("/bin/sh".into()));
    assert_eq!(
        shell_of("me:x:1:1:Me:/home/me:/bin/sh\n"),
        Some("/bin/sh".into())
    );
    for bad in ["", "UserShell: sh", "me:x:1:1::/home/me:/no/such/shell"] {
        assert_eq!(shell_of(bad), None, "{bad:?}");
    }
}
