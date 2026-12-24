//! What goes off as time goes by.

use std::time::Duration;

use super::book::{Book, written};
use super::file;
use super::item::{Due, Item, Repeat, Schedule};
use super::schedule;

/// The wall clock is looked at at least this often: it can be set, and the computer can sleep.
const LOOK: Duration = Duration::from_secs(15);
/// Shown this long after its time, it was missed.
const LATE_MS: i64 = 60_000;

/// One that has just gone off.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Fired {
    pub id: String,
    pub text: String,
    pub chat: Option<String>,
    pub at: i64,
    pub missed: bool,
}

impl Book {
    /// Marks what is due and writes that down before saying so, so that it goes off once. When
    /// it cannot be written it is shown anyway: shown twice after a restart is better than never.
    pub fn tick(&mut self) -> Vec<Fired> {
        self.take_over();
        let now = self.clock.now_ms();
        let awake = self.clock.awake_ms();
        let zone = self.clock.zone();
        let mut fired = Vec::new();
        for item in &mut self.saved.items {
            // When it was due, if it is: the latest of what came due.
            let mut at = None;
            if let Some(deadline) = self.deadlines.get(&item.id)
                && deadline.awake <= awake
            {
                let past = i64::try_from(awake - deadline.awake).unwrap_or(0);
                at = Some(now - past - deadline.late);
                self.deadlines.remove(&item.id);
                if item.snooze.take().is_none()
                    && let Schedule::Timer { ends_at, .. } = &mut item.schedule
                {
                    *ends_at = None;
                }
            }
            if let Schedule::At { next, repeat, day } = &mut item.schedule {
                at = passed(next, *repeat, *day, now, &zone).or(at);
            }
            let Some(at) = at else { continue };
            let missed = now - at > LATE_MS;
            item.due = Some(Due { at, missed });
            fired.push(Fired {
                id: item.id.clone(),
                text: item.text.clone(),
                chat: item.chat.clone(),
                at,
                missed,
            });
        }
        if !fired.is_empty() || self.unsaved {
            self.unsaved = self.readable() && file::save(&self.path, &self.saved).is_err();
        }
        fired
    }

    /// Takes the list over once the SAYA that had it has ended: an app that relaunches itself
    /// can start before the old one is gone.
    fn take_over(&mut self) {
        if self.elsewhere() {
            *self = Self::open(self.path.clone(), self.clock.clone());
        }
    }

    /// How long to sleep before looking again.
    pub fn wait(&self) -> Duration {
        let awake = self.clock.awake_ms();
        let now = self.clock.now_ms();
        let zone = self.clock.zone();
        let counted = self
            .deadlines
            .values()
            .map(|deadline| deadline.awake.saturating_sub(awake));
        let walled = self
            .items()
            .iter()
            .filter_map(|item: &Item| match &item.schedule {
                Schedule::At {
                    next: Some(next), ..
                } => {
                    let at = schedule::instant(next.parse().ok()?, &zone)?;
                    Some(u64::try_from(at - now).unwrap_or(0))
                }
                _ => None,
            });
        counted
            .chain(walled)
            .min()
            .map_or(LOOK, |ms| Duration::from_millis(ms).min(LOOK))
    }
}

/// The latest time of `next` that has come, moving `next` past now.
fn passed(
    next: &mut Option<String>,
    repeat: Option<Repeat>,
    day: i8,
    now: i64,
    zone: &jiff::tz::TimeZone,
) -> Option<i64> {
    let mut local = next.as_deref()?.parse().ok()?;
    let mut at = schedule::instant(local, zone)?;
    if at > now {
        return None;
    }
    let Some(repeat) = repeat else {
        *next = None;
        return Some(at);
    };
    loop {
        let Some(later) = schedule::after(local, repeat, day) else {
            *next = None;
            return Some(at);
        };
        local = later;
        match schedule::instant(local, zone) {
            Some(following) if following <= now => at = following,
            _ => break,
        }
    }
    *next = Some(written(local));
    Some(at)
}
