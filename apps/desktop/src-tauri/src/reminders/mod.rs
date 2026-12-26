//! Timers and reminders. The shell owns the list, the clock and the firing: the page only shows
//! and edits. A reminder shows a notification and a card; it runs nothing and sends nothing.

mod announce;
pub mod book;
mod chat;
pub mod clock;
pub mod commands;
mod file;
mod firing;
pub mod item;
pub mod schedule;
pub mod service;
mod view;

#[cfg(test)]
mod testing;
