//! The sidecar: spawn, lifecycle, relay and the commands that expose them.

pub mod commands;
pub mod consent;
mod lifecycle;
mod relay;
mod send;
mod spawn;

#[cfg(all(test, unix))]
mod live_mcp_tests;
#[cfg(all(test, unix))]
mod live_rig_tests;
#[cfg(all(test, unix))]
mod live_tests;

pub use lifecycle::EngineState;

/// The bundled engine binary, from the same place the engine is spawned: next to the app
/// executable. Nothing from the webview picks it.
pub fn sidecar_program() -> Result<std::path::PathBuf, crate::error::AppError> {
    let exe = std::env::current_exe()
        .map_err(|_| crate::error::AppError::NotFound("no app path".into()))?;
    spawn::sidecar_path(&exe)
        .ok_or_else(|| crate::error::AppError::NotFound("no engine path".into()))
}
