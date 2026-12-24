//! The power assertion: a `caffeinate -i -w <this process>` helper that this struct starts and
//! stops. Only this process's own child is ever signalled, by handle, never by name.

use std::io;
use std::process::Child;
#[cfg(target_os = "macos")]
use std::process::{Command, Stdio};
use std::sync::Mutex;

use crate::error::AppError;

#[derive(Default)]
pub struct KeepAwake {
    helper: Mutex<Option<Child>>,
}

/// The real helper (macOS only): prevents idle sleep and exits when this process does.
#[cfg(target_os = "macos")]
fn launch() -> io::Result<Child> {
    Command::new("/usr/bin/caffeinate")
        .args(["-i", "-w", &std::process::id().to_string()])
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
}

/// Other platforms: nothing to hold. The setting is simply a no-op there.
#[cfg(not(target_os = "macos"))]
fn launch() -> io::Result<Child> {
    Err(io::Error::from(io::ErrorKind::Unsupported))
}

fn stop(child: &mut Child) {
    let _ = child.kill();
    let _ = child.wait();
}

impl KeepAwake {
    /// Holds or releases the assertion with the real helper.
    pub fn set(&self, on: bool) -> Result<(), AppError> {
        self.set_with(on, launch)
    }

    /// As `set`, with the helper started by `start` (a test passes a stand-in).
    pub fn set_with(
        &self,
        on: bool,
        start: impl FnOnce() -> io::Result<Child>,
    ) -> Result<(), AppError> {
        let mut held = self
            .helper
            .lock()
            .map_err(|_| AppError::Workspace("power state unavailable".into()))?;
        // A helper that already exited (it was killed from outside) is not held any more.
        if held
            .as_mut()
            .is_some_and(|child| matches!(child.try_wait(), Ok(Some(_)) | Err(_)))
        {
            *held = None;
        }
        match (on, held.is_some()) {
            (true, false) => {
                *held = start()
                    .map(Some)
                    .map_err(|_| AppError::Workspace("could not keep the Mac awake".into()))?;
            }
            (false, true) => {
                if let Some(mut child) = held.take() {
                    stop(&mut child);
                }
            }
            _ => {}
        }
        Ok(())
    }

    /// Whether the assertion is held right now.
    #[cfg(all(test, unix))]
    pub fn is_held(&self) -> bool {
        self.helper.lock().is_ok_and(|h| h.is_some())
    }

    /// Lets go. Called when the app quits.
    pub fn release(&self) {
        let _ = self.set_with(false, || Err(io::Error::from(io::ErrorKind::Other)));
    }
}

impl Drop for KeepAwake {
    fn drop(&mut self) {
        self.release();
    }
}

// The stand-in helper is `sleep`, ended with `kill`; keep-awake itself is macOS only.
#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::cell::Cell;
    use std::process::{Command, Stdio};

    /// A long sleep stands in for the helper; only the handle's lifecycle is under test.
    fn stand_in() -> io::Result<Child> {
        Command::new("sleep")
            .arg("60")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
    }

    fn pid(awake: &KeepAwake) -> u32 {
        awake.helper.lock().unwrap().as_ref().unwrap().id()
    }

    fn alive(pid: u32) -> bool {
        // Signal 0 only checks that the process exists.
        Command::new("kill")
            .args(["-0", &pid.to_string()])
            .stderr(Stdio::null())
            .status()
            .is_ok_and(|s| s.success())
    }

    #[test]
    fn holds_while_wanted_starts_one_helper_and_releases_it() {
        let awake = KeepAwake::default();
        let starts = Cell::new(0);
        let start = || {
            starts.set(starts.get() + 1);
            stand_in()
        };
        awake.set_with(true, start).unwrap();
        awake
            .set_with(true, || panic!("already held: no second helper"))
            .unwrap();
        assert!(awake.is_held());
        assert_eq!(starts.get(), 1);
        let held = pid(&awake);
        assert!(alive(held));
        let started = std::time::Instant::now();
        awake.set_with(false, || panic!("not needed")).unwrap();
        // Releasing ends the helper at once; it does not wait for it to finish on its own.
        assert!(started.elapsed() < std::time::Duration::from_secs(10));
        assert!(!awake.is_held());
        assert!(!alive(held), "the helper must be gone after release");
        // Releasing again is harmless.
        awake.set_with(false, || panic!("not needed")).unwrap();
    }

    #[test]
    fn a_helper_that_cannot_start_is_an_error_and_holds_nothing() {
        let awake = KeepAwake::default();
        let result = awake.set_with(true, || Err(io::Error::from(io::ErrorKind::NotFound)));
        assert!(result.is_err());
        assert!(!awake.is_held());
    }

    #[test]
    fn dropping_the_state_ends_the_helper() {
        let awake = KeepAwake::default();
        awake.set_with(true, stand_in).unwrap();
        let held = pid(&awake);
        drop(awake);
        assert!(!alive(held));
    }

    #[test]
    fn a_helper_that_exited_on_its_own_is_started_again_when_wanted() {
        let awake = KeepAwake::default();
        awake.set_with(true, stand_in).unwrap();
        let first = pid(&awake);
        // Ends it from outside, the way a stray signal would; then wait until it is reaped.
        Command::new("kill")
            .arg(first.to_string())
            .status()
            .unwrap();
        for _ in 0..200 {
            if !alive(first) {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(10));
        }
        awake.set_with(true, stand_in).unwrap();
        assert!(awake.is_held());
        assert_ne!(pid(&awake), first);
    }
}
