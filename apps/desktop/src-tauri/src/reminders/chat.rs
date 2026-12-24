//! What one chat's model may see and stop: the reminders set in that chat, and no others. A
//! forked or imported chat has an id of its own, so it is another chat.

use super::book::{Book, Refused};
use super::item::Item;

impl Book {
    pub fn of_chat<'a>(&'a self, chat: &'a str) -> impl Iterator<Item = &'a Item> {
        self.items()
            .iter()
            .filter(move |item| item.chat.as_deref() == Some(chat))
    }

    /// Another chat's id answers as one that does not exist does.
    pub fn cancel_in(&mut self, chat: &str, id: &str) -> Result<bool, Refused> {
        if !self.of_chat(chat).any(|item| item.id == id) {
            return Ok(false);
        }
        self.cancel(id)
    }
}
