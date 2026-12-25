//! The list, and what the user or the model does to it.

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Arc;

use super::clock::Clock;
use super::file::{self, Loaded, Saved};
use super::item::{
    Item, MAX_ITEMS, MAX_PER_CHAT, MAX_SECONDS, MAX_TEXT, MAX_WAITING, MIN_SECONDS, Repeat,
    SNOOZE_MS, Schedule, Wish, plain,
};
use super::schedule;
use jiff::civil::{DateTime, Weekday};

/// Why something was not done, as one plain sentence.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refused(pub String);

fn no<T>(sentence: &str) -> Result<T, Refused> {
    Err(Refused(sentence.to_string()))
}

/// Where a new one comes from.
#[derive(Debug, Clone, Default)]
pub struct Origin {
    pub chat: Option<String>,
    pub by_model: bool,
}

/// A time counted by the clock that runs during sleep and that setting the clock leaves alone.
#[derive(Debug, Clone, Copy)]
pub(super) struct Deadline {
    pub awake: u64,
    /// How late it already was when it was read from the file.
    pub late: i64,
}

pub struct Book {
    pub(super) path: PathBuf,
    pub(super) clock: Arc<dyn Clock>,
    pub(super) saved: Saved,
    /// Of timers and of "remind me again".
    pub(super) deadlines: HashMap<String, Deadline>,
    pub(super) unsaved: bool,
    source: Source,
    damaged: bool,
    /// Held while this list is open: one running app keeps the reminders.
    _lock: Option<file::Lock>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Source {
    Ours,
    /// The file is there and cannot be used.
    Unreadable,
    /// Another running SAYA has it.
    Elsewhere,
}

impl Book {
    pub fn open(path: PathBuf, clock: Arc<dyn Clock>) -> Self {
        let (lock, taken) = file::lock(&path);
        let loaded = if taken { None } else { Some(file::load(&path)) };
        let (saved, source, damaged) = match loaded {
            Some(Loaded::Read(saved)) => (saved, Source::Ours, false),
            Some(Loaded::Damaged(saved)) => (saved, Source::Ours, true),
            Some(Loaded::Unreadable) => (Saved::default(), Source::Unreadable, false),
            None => (Saved::default(), Source::Elsewhere, false),
        };
        let mut book = Self {
            path,
            clock,
            saved,
            deadlines: HashMap::new(),
            unsaved: damaged,
            source,
            damaged,
            _lock: lock,
        };
        let now = book.clock.now_ms();
        let ends: Vec<_> = book
            .saved
            .items
            .iter()
            .filter_map(|item| match (item.snooze, &item.schedule) {
                (Some(at), _) => Some((item.id.clone(), at, SNOOZE_MS)),
                (None, Schedule::Timer { seconds, ends_at }) => {
                    ends_at.map(|at| (item.id.clone(), at, i64::from(*seconds) * 1000))
                }
                _ => None,
            })
            .collect();
        for (id, at, longest) in ends {
            // A clock set back while SAYA was closed does not make it longer than it was.
            book.count_down(id, (at - now).clamp(0, longest), (now - at).max(0));
        }
        book
    }

    fn count_down(&mut self, id: String, ms: i64, late: i64) {
        let awake = self.clock.awake_ms() + u64::try_from(ms).unwrap_or(0);
        self.deadlines.insert(id, Deadline { awake, late });
    }

    pub fn items(&self) -> &[Item] {
        &self.saved.items
    }

    /// The file holds something older than the list: the next look writes it again.
    #[cfg(test)]
    pub fn unsaved(&self) -> bool {
        self.unsaved
    }

    /// The file could not be understood when it was read, and was kept aside.
    pub fn damaged(&self) -> bool {
        self.damaged
    }

    pub fn readable(&self) -> bool {
        self.source == Source::Ours
    }

    pub fn elsewhere(&self) -> bool {
        self.source == Source::Elsewhere
    }

    pub(super) fn refuse_unless_ours(&self) -> Result<(), Refused> {
        match self.source {
            Source::Ours => Ok(()),
            Source::Unreadable => {
                no("Your reminders could not be read, so nothing can be changed.")
            }
            Source::Elsewhere => no("Another SAYA that is open is keeping your reminders."),
        }
    }

    /// Writes a change, or undoes it: nothing is said to be set that is not on the disk.
    fn change<T>(&mut self, edit: impl FnOnce(&mut Vec<Item>) -> T) -> Result<T, Refused> {
        self.refuse_unless_ours()?;
        let before = self.saved.items.clone();
        let out = edit(&mut self.saved.items);
        if file::save(&self.path, &self.saved).is_err() {
            self.saved.items = before;
            return no("It could not be saved. The disk may be full.");
        }
        self.unsaved = false;
        Ok(out)
    }

    fn find(&self, id: &str) -> Option<&Item> {
        self.saved.items.iter().find(|item| item.id == id)
    }

    pub fn add(&mut self, wish: Wish, origin: Origin) -> Result<Item, Refused> {
        self.refuse_unless_ours()?;
        let text = plain(&wish.text);
        if text.chars().count() > MAX_TEXT {
            return no("The text can be 200 characters at most.");
        }
        let waiting = || self.saved.items.iter().filter(|item| item.waiting());
        if waiting().count() >= MAX_WAITING || self.saved.items.len() >= MAX_ITEMS {
            return no("The list is full: 100 can be waiting at once. Remove one first.");
        }
        if origin.by_model
            && waiting()
                .filter(|item| item.by_model && item.chat == origin.chat)
                .count()
                >= MAX_PER_CHAT
        {
            return no("This chat already has 20 waiting.");
        }
        let schedule = self.schedule(&wish, &text)?;
        self.saved.next += 1;
        let item = Item {
            id: format!("r{}", self.saved.next),
            text,
            chat: origin.chat,
            by_model: origin.by_model,
            schedule,
            snooze: None,
            due: None,
        };
        let added = item.clone();
        self.change(|items| items.push(added))?;
        if let Schedule::Timer { seconds, .. } = item.schedule {
            self.count_down(item.id.clone(), i64::from(seconds) * 1000, 0);
        }
        Ok(item)
    }

    fn schedule(&self, wish: &Wish, text: &str) -> Result<Schedule, Refused> {
        match (wish.in_seconds, wish.at.as_deref()) {
            (Some(seconds), None) => {
                if wish.repeat.is_some() {
                    return no("A timer does not repeat.");
                }
                if !(MIN_SECONDS..=MAX_SECONDS).contains(&seconds) {
                    return no("A timer can be from 5 seconds to 24 hours.");
                }
                Ok(Schedule::Timer {
                    seconds,
                    ends_at: Some(self.clock.now_ms() + i64::from(seconds) * 1000),
                })
            }
            (None, Some(at)) => {
                if text.is_empty() {
                    return no("A reminder needs something to say.");
                }
                let Some(mut local) = parse(at) else {
                    return no("That is not a date and time.");
                };
                let day = local.day();
                let weekend = matches!(local.weekday(), Weekday::Saturday | Weekday::Sunday);
                if wish.repeat == Some(Repeat::Weekdays) && weekend {
                    local = schedule::after(local, Repeat::Weekdays, day).unwrap_or(local);
                }
                let when = schedule::instant(local, &self.clock.zone());
                if when.is_none_or(|when| when <= self.clock.now_ms()) {
                    return no("That time is in the past.");
                }
                Ok(Schedule::At {
                    next: Some(written(local)),
                    repeat: wish.repeat,
                    day,
                })
            }
            _ => no("Give either a length of time or a date and time."),
        }
    }

    /// Stops it from going off again. A card that is showing stays until it is answered.
    pub fn cancel(&mut self, id: &str) -> Result<bool, Refused> {
        if !self.find(id).is_some_and(Item::waiting) {
            return Ok(false);
        }
        self.change(|items| {
            for item in items.iter_mut().filter(|item| item.id == id) {
                item.snooze = None;
                match &mut item.schedule {
                    Schedule::Timer { ends_at, .. } => *ends_at = None,
                    Schedule::At { next, .. } => *next = None,
                }
            }
            items.retain(|item| item.id != id || item.due.is_some());
        })?;
        self.deadlines.remove(id);
        Ok(true)
    }

    /// Its card was seen.
    pub fn done(&mut self, id: &str) -> Result<bool, Refused> {
        if self.find(id).is_none_or(|item| item.due.is_none()) {
            return Ok(false);
        }
        self.change(|items| {
            for item in items.iter_mut().filter(|item| item.id == id) {
                item.due = None;
            }
            items.retain(|item| item.id != id || item.waiting());
        })?;
        Ok(true)
    }

    /// "Remind me again in 10 minutes".
    pub fn snooze(&mut self, id: &str) -> Result<bool, Refused> {
        if self.find(id).is_none_or(|item| item.due.is_none()) {
            return Ok(false);
        }
        let at = self.clock.now_ms() + SNOOZE_MS;
        self.change(|items| {
            for item in items.iter_mut().filter(|item| item.id == id) {
                item.due = None;
                item.snooze = Some(at);
            }
        })?;
        self.count_down(id.to_string(), SNOOZE_MS, 0);
        Ok(true)
    }
}

/// Exactly `YYYY-MM-DDTHH:MM`.
fn parse(at: &str) -> Option<DateTime> {
    let format = "%Y-%m-%dT%H:%M";
    let local = DateTime::strptime(format, at).ok()?;
    (local.strftime(format).to_string() == at).then_some(local)
}

pub(super) fn written(local: DateTime) -> String {
    local.strftime("%Y-%m-%dT%H:%M:%S").to_string()
}

#[cfg(test)]
#[path = "book_tests.rs"]
pub(crate) mod tests;

#[cfg(test)]
#[path = "limits_tests.rs"]
mod limits_tests;
