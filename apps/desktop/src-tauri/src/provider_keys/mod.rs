//! Provider keys: stored by the bundled engine's own `config key` command in the OS key store.
//! The key text passes through here once, on the child's stdin. It is never in an argument or
//! the environment, never stored, logged, emitted or put in an error.

pub mod commands;
pub mod pages;
#[cfg(test)]
mod tests;

use std::io::Write as _;
use std::path::Path;
use std::process::Stdio;
use std::time::{Duration, Instant};

use crate::error::AppError;

/// The longest the engine's key command may take.
pub const TIMEOUT: Duration = Duration::from_secs(15);
/// The engine reads one bounded line; a longer key would be refused there too.
const MAX_KEY_BYTES: usize = 8 * 1024;

/// A key name the engine accepts: lowercase letters, digits, `_`, `.`, `-`; at most 64.
pub fn validate_name(name: &str) -> Result<(), AppError> {
    let ok = !name.is_empty()
        && name.len() <= 64
        && name.starts_with(|c: char| c.is_ascii_lowercase() || c.is_ascii_digit())
        && name
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || matches!(c, '_' | '.' | '-'));
    if ok {
        Ok(())
    } else {
        Err(AppError::Denied(
            "that name is not allowed for a stored key".into(),
        ))
    }
}

/// A key buffer that is overwritten when it goes out of scope.
struct Secret(Vec<u8>);

impl Drop for Secret {
    fn drop(&mut self) {
        for byte in self.0.iter_mut() {
            // Volatile so the wipe is not optimised away.
            unsafe { std::ptr::write_volatile(byte, 0) };
        }
    }
}

fn secret_from(key: String) -> Result<Secret, AppError> {
    let secret = Secret(key.into_bytes());
    if secret.0.is_empty() || secret.0.len() > MAX_KEY_BYTES || secret.0.contains(&b'\n') {
        return Err(AppError::Denied("that key cannot be stored".into()));
    }
    Ok(secret)
}

/// Runs `program args…` with `stdin` (when given) on its standard input. Output is discarded:
/// nothing the child prints can reach a message. Fails after `timeout`, killing the child.
fn run(
    program: &Path,
    args: &[&str],
    stdin: Option<Secret>,
    timeout: Duration,
) -> Result<(), AppError> {
    let failed = |reason: &str| AppError::Spawn(format!("the key store: {reason}"));
    let mut child = crate::os::command(program)
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| failed("could not start"))?;
    if let Some(mut pipe) = child.stdin.take()
        && let Some(secret) = &stdin
    {
        // A child that exits early closes the pipe: the exit status below tells.
        let _ = pipe.write_all(&secret.0);
        let _ = pipe.write_all(b"\n");
    }
    drop(stdin);
    let deadline = Instant::now() + timeout;
    loop {
        match child.try_wait() {
            Ok(Some(status)) if status.success() => return Ok(()),
            Ok(Some(_)) => return Err(failed("the engine refused the request")),
            Ok(None) if Instant::now() < deadline => std::thread::sleep(Duration::from_millis(20)),
            Ok(None) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err(failed("timed out"));
            }
            Err(_) => return Err(failed("could not be read")),
        }
    }
}

/// `saya config key set <name>` with the key on stdin.
pub fn store(
    program: &Path,
    prefix: &[&str],
    name: &str,
    key: String,
    t: Duration,
) -> Result<(), AppError> {
    validate_name(name)?;
    let secret = secret_from(key)?;
    let mut args = prefix.to_vec();
    args.extend(["config", "key", "set", name]);
    run(program, &args, Some(secret), t)
}

/// `saya config key delete <name>`.
pub fn delete(program: &Path, prefix: &[&str], name: &str, t: Duration) -> Result<(), AppError> {
    validate_name(name)?;
    let mut args = prefix.to_vec();
    args.extend(["config", "key", "delete", name]);
    run(program, &args, None, t)
}
