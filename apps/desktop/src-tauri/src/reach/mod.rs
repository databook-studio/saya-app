//! "Open from anywhere" (a system-wide shortcut that brings SAYA up) and "Open at login". Both
//! are off until the user turns them on, and nothing is registered with the system before that.
//! Neither acts on a chat or sends anything.

pub mod closing;
pub mod commands;
mod global;
pub mod login;
pub mod plan;
pub mod shortcut;
pub mod store;
mod window;

pub use window::{at_setup, prepare, pressed, remember_tray};
