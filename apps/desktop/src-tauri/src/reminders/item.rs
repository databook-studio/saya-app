//! One timer or reminder as it is kept, and what a new one may look like.

use serde::{Deserialize, Serialize};

/// Most that may be waiting, and most one chat's model may have waiting.
pub const MAX_WAITING: usize = 100;
pub const MAX_PER_CHAT: usize = 20;
/// Waiting ones and unanswered cards together.
pub const MAX_ITEMS: usize = 200;
pub const MAX_TEXT: usize = 200;
pub const MIN_SECONDS: u32 = 5;
pub const MAX_SECONDS: u32 = 86_400;
/// "Remind me again in 10 minutes".
pub const SNOOZE_MS: i64 = 10 * 60 * 1000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Repeat {
    Daily,
    Weekdays,
    Weekly,
    Monthly,
}

/// When it goes off. A timer is a length of time; a reminder is a time on the wall clock.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "lowercase",
    rename_all_fields = "camelCase"
)]
pub enum Schedule {
    Timer {
        seconds: u32,
        /// When it is up, in milliseconds since 1970; none once it has gone off.
        ends_at: Option<i64>,
    },
    At {
        /// The next time, as local wall time `YYYY-MM-DDTHH:MM:SS`; none once a single one
        /// has gone off.
        next: Option<String>,
        repeat: Option<Repeat>,
        /// The day of the month a monthly one returns to.
        day: i8,
    },
}

/// It went off and nobody has said they saw it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Due {
    /// When it was due, in milliseconds since 1970.
    pub at: i64,
    /// SAYA was closed, or the computer slept, at that time.
    pub missed: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Item {
    pub id: String,
    pub text: String,
    /// The chat it came from.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub chat: Option<String>,
    #[serde(default)]
    pub by_model: bool,
    pub schedule: Schedule,
    /// "Remind me again": when, in milliseconds since 1970.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub snooze: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<Due>,
}

impl Item {
    /// Whether it will still go off.
    pub fn waiting(&self) -> bool {
        self.snooze.is_some()
            || match &self.schedule {
                Schedule::Timer { ends_at, .. } => ends_at.is_some(),
                Schedule::At { next, .. } => next.is_some(),
            }
    }
}

/// What the page or the model asks to have set. Exactly one of `in_seconds` and `at`.
#[derive(Debug, Clone, Default, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Wish {
    #[serde(default)]
    pub text: String,
    pub in_seconds: Option<u32>,
    /// Local wall time `YYYY-MM-DDTHH:MM`, without a zone.
    pub at: Option<String>,
    pub repeat: Option<Repeat>,
}

/// Plain text on one line: control characters and the marks that reorder text are removed.
pub fn plain(text: &str) -> String {
    let hidden = |c: char| matches!(c, '\u{200e}' | '\u{200f}' | '\u{202a}'..='\u{202e}' | '\u{2066}'..='\u{2069}');
    let spaced: String = text
        .chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| !c.is_control() && !hidden(*c))
        .collect();
    spaced.split_whitespace().collect::<Vec<_>>().join(" ")
}
