//! The commands of chats without a folder. The page can name only a folder the app made; the
//! destination of a copy and the answer about deleting come from native dialogs.

use std::sync::Arc;
use std::time::Instant;

use serde::Serialize;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_dialog::{MessageDialogButtons, MessageDialogKind, MessageDialogResult};

use super::{Chats, Saved};
use crate::error::AppError;
use crate::workspace::commands::blocking;

const DELETE: &str = "Delete chat and files";
const KEEP: &str = "Keep files";

type Own<'a> = State<'a, Arc<Chats>>;

/// What became of a chat's files when the person asked to delete the chat.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Outcome {
    Deleted,
    Kept,
    Cancelled,
}

/// What the person wants done with a chat's files when the chat is deleted for good.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum Confirmed {
    Delete,
    Keep,
    Cancel,
    /// The folder holds nothing, so nothing was asked.
    Empty,
}

fn path_text(path: std::path::PathBuf) -> String {
    path.to_string_lossy().into_owned()
}

#[tauri::command]
pub async fn chats_root(chats: Own<'_>) -> Result<String, AppError> {
    chats.root().map(path_text)
}

#[tauri::command]
pub async fn chat_folder_create(chats: Own<'_>) -> Result<String, AppError> {
    let chats = Arc::clone(&chats);
    blocking(move || chats.create().map(path_text)).await
}

/// True when the chat's files are gone, so that it can only be read.
#[tauri::command]
pub async fn chat_folder_open(folder: String, chats: Own<'_>) -> Result<bool, AppError> {
    let chats = Arc::clone(&chats);
    blocking(move || chats.open(&folder)).await
}

/// Copies the chat's files into a folder the person chooses. None when they cancel.
#[tauri::command]
pub async fn chat_folder_save<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    chats: Own<'_>,
) -> Result<Option<Saved>, AppError> {
    let chats = Arc::clone(&chats);
    blocking(move || {
        let folder = chats.own(&folder)?;
        let picked = crate::dialog::file(&app)
            .set_title("Save this chat's files to a folder")
            .blocking_pick_folder();
        let Some(to) = picked.and_then(|p| p.into_path().ok()) else {
            return Ok(None);
        };
        super::save(&folder, &to, &chats.root()?).map(Some)
    })
    .await
}

/// Deletes a chat's folder: without a word when it holds nothing, else as the person answers.
#[tauri::command]
pub async fn chat_folder_delete<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    chats: Own<'_>,
) -> Result<Outcome, AppError> {
    let chats = Arc::clone(&chats);
    blocking(move || {
        delete_with(&chats, &folder, |files, path| {
            ask(&app, question(files, path))
        })
    })
    .await
}

/// The one question before a chat is deleted for good. Removes nothing: a "delete" answer
/// lets the next removal of this folder go ahead without asking again.
#[tauri::command]
pub async fn chat_folder_confirm_delete<R: Runtime>(
    app: AppHandle<R>,
    folder: String,
    title: String,
    reminds: bool,
    chats: Own<'_>,
) -> Result<Confirmed, AppError> {
    let chats = Arc::clone(&chats);
    blocking(move || {
        confirm_with(&chats, &folder, |files, path| {
            ask(&app, question_for_good(&title, files, path, reminds))
        })
    })
    .await
}

fn ask<R: Runtime>(app: &AppHandle<R>, text: String) -> Outcome {
    let answer = crate::dialog::message(app, text)
        .title("Delete this chat?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::YesNoCancelCustom(
            DELETE.into(),
            KEEP.into(),
            "Cancel".into(),
        ))
        .blocking_show_with_result();
    answered(&answer)
}

fn question_for_good(title: &str, files: usize, path: &str, reminds: bool) -> String {
    // Which chat: the dialog stands on its own, away from the row it was asked from.
    let chat = match title.trim() {
        "" => "The chat".to_string(),
        title => format!("\"{}\"", crate::shown::text(title, 80)),
    };
    let stay = if reminds {
        " Reminders it set stay."
    } else {
        ""
    };
    format!(
        "{chat} and its history are deleted for good.{stay}\n\n{}",
        question(files, path)
    )
}

fn confirm_with(
    chats: &Chats,
    folder: &str,
    ask: impl FnOnce(usize, &str) -> Outcome,
) -> Result<Confirmed, AppError> {
    let own = chats.own(folder)?;
    chats.take_approval(folder);
    let files = super::count(&own);
    if files == 0 {
        return Ok(Confirmed::Empty);
    }
    Ok(match ask(files, folder) {
        Outcome::Deleted => {
            chats.approve_at(folder, Instant::now());
            Confirmed::Delete
        }
        Outcome::Kept => Confirmed::Keep,
        Outcome::Cancelled => Confirmed::Cancel,
    })
}

fn question(files: usize, path: &str) -> String {
    let holds = match files {
        1 => "1 file".to_string(),
        n => format!("{n} files"),
    };
    format!(
        "This chat's folder holds {holds}.\n\nIf you keep them, they stay where they are:\n{}",
        crate::shown::text(path, 300)
    )
}

/// Only the two named buttons do anything; closing the question is a Cancel.
fn answered(answer: &MessageDialogResult) -> Outcome {
    match answer {
        MessageDialogResult::Yes => Outcome::Deleted,
        MessageDialogResult::No => Outcome::Kept,
        MessageDialogResult::Custom(label) if label == DELETE => Outcome::Deleted,
        MessageDialogResult::Custom(label) if label == KEEP => Outcome::Kept,
        _ => Outcome::Cancelled,
    }
}

fn delete_with(
    chats: &Chats,
    folder: &str,
    ask: impl FnOnce(usize, &str) -> Outcome,
) -> Result<Outcome, AppError> {
    let own = chats.own(folder)?;
    let agreed = chats.take_approval(folder);
    let outcome = match super::count(&own) {
        0 => Outcome::Deleted,
        _ if agreed => Outcome::Deleted,
        files => ask(files, folder),
    };
    if outcome == Outcome::Deleted {
        chats.remove(folder)?;
    }
    Ok(outcome)
}

#[cfg(test)]
#[path = "commands_tests.rs"]
mod tests;
