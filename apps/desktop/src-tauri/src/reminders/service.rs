//! The list in the running app, and the thread that looks at the clock.

use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex, PoisonError};

use tauri::{AppHandle, Emitter as _, Runtime};

use super::announce::notes;
use super::book::{Book, Refused};
use super::clock::{Clock, System};
use crate::error::AppError;

/// Emitted when the list changes: the page reads it again.
pub const EVENT_CHANGED: &str = "reminders://changed";

#[derive(Default)]
pub struct Reminders {
    book: Mutex<Option<Book>>,
    wake: Condvar,
}

impl Reminders {
    /// Reads the file and starts looking at the clock.
    pub fn start<R: Runtime>(self: &Arc<Self>, app: AppHandle<R>, path: PathBuf) {
        let clock: Arc<dyn Clock> = Arc::new(System);
        *self.lock() = Some(Book::open(path, clock.clone()));
        let service = Arc::clone(self);
        std::thread::spawn(move || service.watch(&app, clock.as_ref()));
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, Option<Book>> {
        self.book.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn watch<R: Runtime>(&self, app: &AppHandle<R>, clock: &dyn Clock) {
        let mut held = self.lock();
        loop {
            let Some(book) = held.as_mut() else { return };
            let fired = book.tick();
            if !fired.is_empty() {
                // Outside the lock: a notification can take a while to be handed over.
                drop(held);
                for note in notes(&fired, &clock.zone()) {
                    show(app, note);
                }
                let _ = app.emit(EVENT_CHANGED, ());
                held = self.lock();
                continue;
            }
            let wait = book.wait();
            held = self
                .wake
                .wait_timeout(held, wait)
                .unwrap_or_else(PoisonError::into_inner)
                .0;
        }
    }

    /// Runs something on the list, then has the thread look again.
    pub fn with<T>(
        &self,
        act: impl FnOnce(&mut Book) -> Result<T, Refused>,
    ) -> Result<T, AppError> {
        let mut held = self.lock();
        let Some(book) = held.as_mut() else {
            return Err(AppError::Storage("reminders are not available".into()));
        };
        let out = act(book).map_err(|refused| AppError::Denied(refused.0));
        drop(held);
        self.wake.notify_all();
        out
    }
}

/// Waiting for a click can take as long as the notification stays up: each has its own thread.
fn show<R: Runtime>(app: &AppHandle<R>, note: crate::notify::note::Note) {
    let app = app.clone();
    std::thread::spawn(move || crate::notify::commands::deliver(&app, note));
}
