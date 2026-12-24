//! Keeping the Mac awake while a chat runs. The webview asks with one boolean; this side holds
//! a power assertion only while it is wanted and lets go on release, on quit, and if this
//! process dies (the helper waits on this process's id).

mod awake;
pub mod commands;

pub use awake::KeepAwake;
