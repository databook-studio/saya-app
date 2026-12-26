//! The time, as the reminders see it. Tests give their own.

use std::time::{SystemTime, UNIX_EPOCH};

use jiff::tz::TimeZone;

pub trait Clock: Send + Sync {
    /// The wall clock, in milliseconds since 1970.
    fn now_ms(&self) -> i64;
    /// Milliseconds since the computer started, time asleep included. Setting the wall clock
    /// does not move it.
    fn awake_ms(&self) -> u64;
    /// The computer's time zone as it is now.
    fn zone(&self) -> TimeZone;
}

pub struct System;

impl Clock for System {
    fn now_ms(&self) -> i64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |d| i64::try_from(d.as_millis()).unwrap_or(i64::MAX))
    }

    fn awake_ms(&self) -> u64 {
        since_boot_ms()
    }

    fn zone(&self) -> TimeZone {
        // Asked for each time: a zone changed while SAYA runs counts at once.
        iana_time_zone::get_timezone()
            .ok()
            .and_then(|name| TimeZone::get(&name).ok())
            .unwrap_or_else(TimeZone::system)
    }
}

/// Linux's monotonic clock stops during sleep; its boot-time clock does not. macOS's monotonic
/// clock counts sleep.
#[cfg(unix)]
fn since_boot_ms() -> u64 {
    #[cfg(any(target_os = "linux", target_os = "android"))]
    let clock = libc::CLOCK_BOOTTIME;
    #[cfg(not(any(target_os = "linux", target_os = "android")))]
    let clock = libc::CLOCK_MONOTONIC;
    let mut now = libc::timespec {
        tv_sec: 0,
        tv_nsec: 0,
    };
    // SAFETY: `now` is a valid, writable timespec, and the clock id is a constant of this system.
    if unsafe { libc::clock_gettime(clock, &raw mut now) } != 0 {
        return 0;
    }
    let seconds = u64::try_from(now.tv_sec).unwrap_or(0);
    seconds * 1000 + u64::try_from(now.tv_nsec).unwrap_or(0) / 1_000_000
}

#[cfg(windows)]
fn since_boot_ms() -> u64 {
    // SAFETY: takes nothing and returns a number.
    unsafe { windows_sys::Win32::System::SystemInformation::GetTickCount64() }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_systems_clocks_move_forward() {
        let (wall, awake) = (System.now_ms(), System.awake_ms());
        // Longer than the steps of about 16 ms in which Windows counts.
        std::thread::sleep(std::time::Duration::from_millis(100));
        assert!(System.now_ms() > wall);
        assert!(System.awake_ms() >= awake + 50);
    }
}
