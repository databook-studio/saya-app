use std::path::PathBuf;
use std::time::Duration;

use super::*;

const FAKE_KEY: &str = "fake-test-key-0000-not-real";
const T: Duration = Duration::from_secs(5);
/// Runs the stand-in engine. On Windows it is the shell that comes with git.
const SHELL: &str = if cfg!(windows) {
    r"C:\Program Files\Git\bin\sh.exe"
} else {
    "/bin/sh"
};

/// A fake sidecar: records argv, stdin and environment to files, then exits with `code`.
struct Fake {
    dir: tempfile::TempDir,
}

impl Fake {
    fn new(body: &str) -> Self {
        let dir = tempfile::tempdir().unwrap();
        std::fs::write(
            dir.path().join("fake.sh"),
            body.replace("$D", &dir.path().to_string_lossy().replace('\\', "/")),
        )
        .unwrap();
        Self { dir }
    }
    fn recording(code: i32) -> Self {
        Self::new(&format!(
            "printf '%s\\n' \"$@\" > \"$D/argv\"\nenv > \"$D/env\"\ncat > \"$D/stdin\"\necho \"ignored output $(cat \"$D/stdin\")\" 1>&2\nexit {code}\n"
        ))
    }
    fn script(&self) -> PathBuf {
        self.dir.path().join("fake.sh")
    }
    fn read(&self, name: &str) -> String {
        std::fs::read_to_string(self.dir.path().join(name)).unwrap_or_default()
    }
    fn store(&self, name: &str, key: &str, t: Duration) -> Result<(), AppError> {
        let script = self.script();
        let prefix = [script.to_str().unwrap()];
        super::store(Path::new(SHELL), &prefix, name, key.to_owned(), t)
    }
    fn delete(&self, name: &str) -> Result<(), AppError> {
        let script = self.script();
        let prefix = [script.to_str().unwrap()];
        super::delete(Path::new(SHELL), &prefix, name, T)
    }
}

#[test]
fn the_key_goes_to_stdin_and_never_to_argv_or_the_environment() {
    let fake = Fake::recording(0);
    fake.store("openai", FAKE_KEY, T).unwrap();
    assert_eq!(fake.read("stdin"), format!("{FAKE_KEY}\n"));
    let argv = fake.read("argv");
    assert_eq!(
        argv.lines().collect::<Vec<_>>(),
        ["config", "key", "set", "openai"]
    );
    assert!(!argv.contains(FAKE_KEY));
    assert!(!fake.read("env").contains(FAKE_KEY));
}

#[test]
fn delete_uses_fixed_argv_and_sends_no_input() {
    let fake = Fake::recording(0);
    fake.delete("openai").unwrap();
    assert_eq!(
        fake.read("argv").lines().collect::<Vec<_>>(),
        ["config", "key", "delete", "openai"]
    );
    assert_eq!(fake.read("stdin"), "");
}

#[test]
fn a_refusal_or_timeout_is_an_error_that_carries_no_key_or_child_output() {
    let refusing = Fake::recording(3);
    let error = refusing.store("openai", FAKE_KEY, T).unwrap_err();
    assert!(!format!("{error:?} {error}").contains(FAKE_KEY));
    assert!(!format!("{error}").contains("ignored output"));

    let slow = Fake::new("sleep 5\n");
    let started = Instant::now();
    let error = slow
        .store("openai", FAKE_KEY, Duration::from_millis(300))
        .unwrap_err();
    assert!(started.elapsed() < Duration::from_secs(3));
    assert!(error.to_string().contains("timed out"));
    assert!(!error.to_string().contains(FAKE_KEY));
}

#[test]
fn names_and_keys_are_validated_before_anything_is_spawned() {
    let fake = Fake::recording(0);
    for bad in [
        "",
        "Openai",
        "-x",
        "a b",
        "a/b",
        "../x",
        &"a".repeat(65),
        "x\n",
    ] {
        assert!(fake.store(bad, FAKE_KEY, T).is_err(), "{bad:?}");
        assert!(fake.delete(bad).is_err(), "{bad:?}");
    }
    for ok in ["a", "openai", "my_key.v2-prod", &"a".repeat(64)] {
        assert!(validate_name(ok).is_ok(), "{ok}");
    }
    for bad_key in ["", "two\nlines", &"k".repeat(9000)] {
        assert!(fake.store("openai", bad_key, T).is_err());
    }
    assert_eq!(fake.read("argv"), "", "nothing ran");
}

#[test]
fn a_missing_program_is_a_fixed_message() {
    let error = super::store(
        Path::new("/nonexistent/saya"),
        &[],
        "openai",
        FAKE_KEY.into(),
        T,
    )
    .unwrap_err();
    assert!(!error.to_string().contains(FAKE_KEY));
}
