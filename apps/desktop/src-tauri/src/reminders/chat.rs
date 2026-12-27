//! What one chat's model may see and stop: the reminders set in that chat, and no others. A
//! forked or imported chat has an id of its own, so it is another chat.

use super::book::{Book, Origin, Refused};
use super::file;
use super::item::{Item, Wish};

const OFF: &str = "Setting reminders from a chat is turned off.";

impl Book {
    /// Off too while the list cannot be read.
    pub fn model_may(&self) -> bool {
        self.readable() && !self.saved.model_off
    }

    pub fn allow_model(&mut self, on: bool) -> Result<(), Refused> {
        self.refuse_unless_ours()?;
        let before = self.saved.model_off;
        self.saved.model_off = !on;
        if file::save(&self.path, &self.saved).is_err() {
            self.saved.model_off = before;
            return Err(Refused(
                "It could not be saved. The disk may be full.".into(),
            ));
        }
        self.unsaved = false;
        Ok(())
    }

    /// [`Book::add`], refused for a model while it may not.
    pub fn add_from(&mut self, wish: Wish, origin: Origin) -> Result<Item, Refused> {
        if origin.by_model && !self.model_may() {
            return Err(Refused(OFF.into()));
        }
        self.add(wish, origin)
    }

    /// Nothing while a model may not.
    pub fn of_chat<'a>(&'a self, chat: &'a str) -> impl Iterator<Item = &'a Item> {
        let may = self.model_may();
        self.items()
            .iter()
            .filter(move |item| may && item.chat.as_deref() == Some(chat))
    }

    /// Another chat's id answers as one that does not exist does.
    pub fn cancel_in(&mut self, chat: &str, id: &str) -> Result<bool, Refused> {
        if !self.model_may() {
            return Err(Refused(OFF.into()));
        }
        if !self.of_chat(chat).any(|item| item.id == id) {
            return Ok(false);
        }
        self.cancel(id)
    }
}

#[cfg(test)]
#[path = "chat_tests.rs"]
mod tests;
