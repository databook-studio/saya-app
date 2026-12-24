//! The one error type every command returns. Messages never carry prompts, tool output,
//! environment values or other user data: only what the shell itself did.

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error, Serialize)]
#[serde(tag = "kind", content = "message", rename_all = "snake_case")]
pub enum AppError {
    #[error("the engine is already running")]
    AlreadyRunning,
    #[error("the engine is not running")]
    NotRunning,
    #[error("could not start the engine: {0}")]
    Spawn(String),
    #[error("could not write to the engine: {0}")]
    Write(String),
    #[error("{0}")]
    InvalidLine(String),
    #[error("{0}")]
    Smoke(String),
    #[error("could not use the app's saved state: {0}")]
    Storage(String),
    #[error("{0}")]
    Denied(String),
    #[error("{0}")]
    NotFound(String),
    #[error("{0}")]
    Workspace(String),
    #[error("{0}")]
    Update(String),
}
