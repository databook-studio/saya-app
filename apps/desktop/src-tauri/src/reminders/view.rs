//! How one reads now: what the page and the model are shown.

use serde::Serialize;

use super::book::{Book, written};
use super::item::{Due, Item, Repeat, Schedule};
use super::schedule;

/// How one reads now.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct View {
    pub id: String,
    pub text: String,
    pub kind: &'static str,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub repeat: Option<Repeat>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub chat: Option<String>,
    pub by_model: bool,
    /// Local wall time `YYYY-MM-DDTHH:MM:SS`, while it is still to come.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub next_at: Option<String>,
    /// How long until then.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub remaining_ms: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub due: Option<Due>,
}

impl Book {
    /// The time on the wall here, to the minute.
    pub fn local_now(&self) -> String {
        let at = jiff::Timestamp::from_millisecond(self.clock.now_ms()).unwrap_or_default();
        let local = self.clock.zone().to_datetime(at);
        local.strftime("%Y-%m-%dT%H:%M").to_string()
    }

    pub fn view(&self, item: &Item) -> View {
        let now = self.clock.now_ms();
        let zone = self.clock.zone();
        let counted = self.deadlines.get(&item.id).map(|deadline| {
            let left = deadline.awake.saturating_sub(self.clock.awake_ms());
            let at = now.saturating_add(i64::try_from(left).unwrap_or(0));
            let local = jiff::Timestamp::from_millisecond(at)
                .ok()
                .map(|at| written(zone.to_datetime(at)));
            (local, left)
        });
        let (next_at, remaining_ms) = match (&counted, &item.schedule) {
            (Some((local, left)), _) => (local.clone(), Some(*left)),
            (
                None,
                Schedule::At {
                    next: Some(next), ..
                },
            ) => {
                let left = next
                    .parse()
                    .ok()
                    .and_then(|local| schedule::instant(local, &zone))
                    .map(|at| u64::try_from(at - now).unwrap_or(0));
                (Some(next.clone()), left)
            }
            _ => (None, None),
        };
        let (kind, repeat) = match item.schedule {
            Schedule::Timer { .. } => ("timer", None),
            Schedule::At { repeat, .. } => ("reminder", repeat),
        };
        View {
            id: item.id.clone(),
            text: item.text.clone(),
            kind,
            repeat,
            chat: item.chat.clone(),
            by_model: item.by_model,
            next_at,
            remaining_ms,
            due: item.due.clone(),
        }
    }
}
