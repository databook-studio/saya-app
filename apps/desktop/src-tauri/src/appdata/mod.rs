//! The app's own small files (chat names, pins, recent folders) and the dock badge. Nothing
//! the engine owns lives here, and nothing outside the app data folder is ever touched.

pub mod commands;
pub mod export;
mod files;
pub mod migrate;
