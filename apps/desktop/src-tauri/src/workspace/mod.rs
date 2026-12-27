//! Workspace helpers for the side panels: confined files, read-only git, an opener and
//! user-driven terminal tabs. Everything here is bounded and refuses paths outside a folder
//! the app opened as a chat workspace.

#[cfg(all(test, unix))]
mod bypass_more_tests;
#[cfg(all(test, unix))]
mod bypass_tests;
pub mod commands;
pub mod dropped;
mod dropped_document;
mod files;
#[cfg(all(test, unix))]
mod gate_tests;
mod gh;
mod gh_hosts;
mod git;
mod git_command;
pub mod git_commands;
mod git_exec;
mod git_inspect;
mod git_keys;
mod git_remotes;
pub mod git_trust;
mod git_write;
mod guard;
#[cfg(all(test, unix))]
mod hostile_tests;
mod instructions;
pub(crate) mod open;
mod persist;
mod pr_target;
mod processes;
mod pty;
mod sha256;
pub mod ship_commands;
mod ship_git;
mod ship_lfs;
#[cfg(all(test, unix))]
#[path = "ship_lfs_tests.rs"]
mod ship_lfs_tests;
pub mod trust_commands;
mod worktree;
mod worktree_holds;
mod worktree_record;

pub use guard::Roots;
pub use pty::Terminals;

/// Shared state for the workspace commands.
#[derive(Default)]
pub struct WorkspaceState {
    pub roots: Roots,
    pub terminals: std::sync::Arc<Terminals>,
    /// Worktrees the app created (Rust-side record; the webview cannot write it).
    pub worktrees: worktree_record::Records,
    /// What the window itself saw dropped on it: the only outside files that are ever read.
    pub drops: dropped::Seen,
}
