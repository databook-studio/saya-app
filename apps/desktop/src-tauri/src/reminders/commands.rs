//! What the webview may ask of the reminders.

use std::sync::Arc;

use serde::Serialize;
use tauri::{AppHandle, Emitter as _, Runtime, State};

use super::book::{Origin, Refused};
use super::item::Wish;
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

#[tauri::command]
pub async fn reminders_list(held: Held<'_>) -> Result<Listing, AppError> {
    held.with(|book| {
        Ok::<_, Refused>(Listing {
            reminders: book.items().iter().map(|item| book.view(item)).collect(),
            now: book.local_now(),
            readable: book.readable(),
            damaged: book.damaged(),
            elsewhere: book.elsewhere(),
        })
    })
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
        let item = book.add(wish, origin)?;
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
