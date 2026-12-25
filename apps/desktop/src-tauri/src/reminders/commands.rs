//! What the webview may ask of the reminders.

use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter as _, Runtime, State};

use super::book::{Book, Origin, Refused};
use super::item::{Item, Wish};
use super::service::{EVENT_CHANGED, Reminders};
use super::view::View;
use crate::error::AppError;
use crate::notify::note::MAX_ID;

type Held<'a> = State<'a, Arc<Reminders>>;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Listing {
    pub reminders: Vec<View>,
    /// The local time on the wall, `YYYY-MM-DDTHH:MM`.
    pub now: String,
    pub readable: bool,
    /// The file could not be understood and was kept aside.
    pub damaged: bool,
    /// Another running SAYA keeps them.
    pub elsewhere: bool,
    /// A chat's model may set, list and stop reminders.
    pub model_may: bool,
}

fn chat_of(chat: Option<String>) -> Result<Option<String>, AppError> {
    let fine = |id: &String| {
        !id.is_empty() && id.chars().count() <= MAX_ID && !id.chars().any(char::is_control)
    };
    match chat {
        Some(id) if !fine(&id) => Err(AppError::Denied("invalid chat id".into())),
        chat => Ok(chat),
    }
}

fn changed<R: Runtime, T>(app: &AppHandle<R>, out: Result<T, AppError>) -> Result<T, AppError> {
    let _ = app.emit(EVENT_CHANGED, ());
    out
}

fn listing<'a>(book: &'a Book, items: impl Iterator<Item = &'a Item>) -> Listing {
    Listing {
        reminders: items.map(|item| book.view(item)).collect(),
        now: book.local_now(),
        readable: book.readable(),
        damaged: book.damaged(),
        elsewhere: book.elsewhere(),
        model_may: book.model_may(),
    }
}

#[tauri::command]
pub async fn reminders_list(held: Held<'_>) -> Result<Listing, AppError> {
    held.with(|book| Ok::<_, Refused>(listing(book, book.items().iter())))
}

/// For the model: only what was set in the chat it is in.
#[tauri::command]
pub async fn reminders_chat_list(held: Held<'_>, chat: String) -> Result<Listing, AppError> {
    let chat = chat_of(Some(chat))?.unwrap_or_default();
    held.with(|book| Ok::<_, Refused>(listing(book, book.of_chat(&chat))))
}

/// For the model: stops one only if it was set in the chat it is in.
#[tauri::command]
pub async fn reminders_chat_cancel<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    chat: String,
    id: String,
) -> Result<bool, AppError> {
    let chat = chat_of(Some(chat))?.unwrap_or_default();
    let out = held.with(|book| book.cancel_in(&chat, &id));
    changed(&app, out)
}

#[tauri::command]
pub async fn reminders_add<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    wish: Wish,
    chat: Option<String>,
    by_model: bool,
) -> Result<View, AppError> {
    let origin = Origin {
        chat: chat_of(chat)?,
        by_model,
    };
    let added = held.with(|book| {
        let item = book.add_from(wish, origin)?;
        Ok(book.view(&item))
    });
    changed(&app, added)
}

#[tauri::command]
pub async fn reminders_cancel<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    id: String,
) -> Result<bool, AppError> {
    let out = held.with(|book| book.cancel(&id));
    changed(&app, out)
}

#[tauri::command]
pub async fn reminders_done<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    id: String,
) -> Result<bool, AppError> {
    let out = held.with(|book| book.done(&id));
    changed(&app, out)
}

#[tauri::command]
pub async fn reminders_snooze<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    id: String,
) -> Result<bool, AppError> {
    let out = held.with(|book| book.snooze(&id));
    changed(&app, out)
}

/// Turns reminders set from a chat on or off.
#[tauri::command]
pub async fn reminders_allow_model<R: Runtime>(
    app: AppHandle<R>,
    held: Held<'_>,
    allowed: bool,
) -> Result<(), AppError> {
    let out = held.with(|book| book.allow_model(allowed));
    changed(&app, out)
}
