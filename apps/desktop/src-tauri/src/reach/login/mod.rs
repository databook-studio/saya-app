//! The login entry, in each system's own place, and whether the system will really act on it.
//! The text of each entry is built and judged here, so it is tested on every system.

#[cfg(any(target_os = "linux", test))]
mod linux;
#[cfg(any(target_os = "macos", test))]
mod mac;
#[cfg(any(windows, test))]
mod windows;

/// What the system says, which the user can also change in its own settings.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum State {
    Off,
    On,
    /// The entry is there and the user turned it off in the system's settings.
    TurnedOffBySystem,
}

#[cfg(target_os = "linux")]
#[path = "system_linux.rs"]
mod system;
#[cfg(target_os = "macos")]
#[path = "system_mac.rs"]
mod system;
#[cfg(windows)]
#[path = "system_windows.rs"]
mod system;

pub use system::{read, write};
