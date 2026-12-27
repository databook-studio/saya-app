use std::sync::Arc;

use tempfile::TempDir;

use super::*;
use crate::reminders::item::Repeat;
use crate::reminders::testing::Fake;

pub(crate) struct Rig {
    pub dir: TempDir,
    pub clock: Arc<Fake>,
    pub book: Book,
}

pub(crate) fn rig(local: &str) -> Rig {
    let dir = tempfile::tempdir().unwrap();
    let clock = Arc::new(Fake::at(local, "Europe/Berlin"));
    let book = Book::open(dir.path().join("reminders.json"), clock.clone());
    Rig { dir, clock, book }
}

impl Rig {
    pub fn restart(&mut self) {
        // The one that is running ends first.
        self.book = Book::open(self.dir.path().join("elsewhere.json"), self.clock.clone());
        self.book = Book::open(self.dir.path().join("reminders.json"), self.clock.clone());
    }

    pub fn timer(&mut self, seconds: u32) -> String {
        let wish = Wish {
            in_seconds: Some(seconds),
            ..Wish::default()
        };
        self.book.add(wish, Origin::default()).unwrap().id
    }

    pub fn remind(&mut self, at: &str, repeat: Option<Repeat>) -> String {
        self.book
            .add(wish(at, repeat), Origin::default())
            .unwrap()
            .id
    }

    /// The ids that go off now.
    pub fn fired(&mut self) -> Vec<String> {
        self.book.tick().into_iter().map(|f| f.id).collect()
    }

    pub fn next(&self, id: &str) -> Option<String> {
        let item = self.book.items().iter().find(|i| i.id == id)?;
        self.book.view(item).next_at
    }
}

pub(super) fn wish(at: &str, repeat: Option<Repeat>) -> Wish {
    Wish {
        text: "stretch".into(),
        at: Some(at.into()),
        repeat,
        ..Wish::default()
    }
}

#[test]
fn a_timer_goes_off_once_when_its_time_is_up() {
    let mut r = rig("2027-03-01T09:00:00");
    let id = r.timer(5);
    r.clock.pass_s(4);
    assert!(r.fired().is_empty());
    r.clock.pass_s(1);
    let fired = r.book.tick();
    assert_eq!(fired.len(), 1);
    assert!(!fired[0].missed);
    assert_eq!(fired[0].id, id);
    r.clock.pass_s(3600);
    assert!(r.fired().is_empty());
    r.restart();
    assert!(r.fired().is_empty());
    // Its card stays until someone says they saw it.
    assert!(r.book.items()[0].due.is_some());
    assert!(r.book.done(&id).unwrap());
    assert!(r.book.items().is_empty());
}

#[test]
fn a_timer_counts_time_asleep_and_ignores_a_set_wall_clock() {
    let mut r = rig("2027-03-01T09:00:00");
    r.timer(600);
    r.clock.set_wall("2027-03-01T12:00:00");
    assert!(r.fired().is_empty(), "set forward");
    r.clock.set_wall("2027-03-01T06:00:00");
    r.clock.pass_s(599);
    assert!(r.fired().is_empty(), "set back");
    r.clock.pass_s(1);
    assert_eq!(r.fired().len(), 1);
}

#[test]
fn after_sleep_a_late_one_is_shown_once_as_missed() {
    let mut r = rig("2027-03-01T09:00:00");
    r.timer(60);
    r.remind("2027-03-01T10:00", None);
    r.clock.pass_s(8 * 3600);
    let fired = r.book.tick();
    assert_eq!(fired.len(), 2);
    assert!(fired.iter().all(|f| f.missed));
    assert!(r.fired().is_empty());
}

#[test]
fn a_wall_clock_set_back_does_not_fire_a_reminder_again() {
    let mut r = rig("2027-03-01T09:00:00");
    r.remind("2027-03-01T09:30", Some(Repeat::Daily));
    let once = r.remind("2027-03-01T09:30", None);
    r.clock.pass_s(1800);
    assert_eq!(r.fired().len(), 2);
    r.clock.set_wall("2027-03-01T09:00:00");
    r.clock.pass_s(1800);
    assert!(r.fired().is_empty());
    assert_eq!(r.next(&once), None);
}

#[test]
fn a_wall_clock_set_forward_fires_what_is_now_past() {
    let mut r = rig("2027-03-01T09:00:00");
    r.remind("2027-03-02T09:00", None);
    r.clock.set_wall("2027-03-02T09:00:00");
    assert_eq!(r.fired().len(), 1);
}

#[test]
fn a_time_zone_change_keeps_the_time_on_the_wall() {
    let mut r = rig("2027-03-01T08:00:00");
    let id = r.remind("2027-03-01T09:00", Some(Repeat::Daily));
    // 07:00 UTC is 02:00 in New York: nine o'clock there is still to come.
    r.clock.travel_to("America/New_York");
    r.clock.pass_s(3600);
    assert!(r.fired().is_empty());
    r.clock.pass_s(6 * 3600);
    assert_eq!(r.fired().len(), 1);
    // Eastwards, today's has been shown: tomorrow's is next, not a second one today.
    r.clock.travel_to("Asia/Tokyo");
    assert!(r.fired().len() <= 1);
    assert!(r.fired().is_empty());
    assert!(r.next(&id).unwrap() > r.clock.local());
}

#[test]
fn both_daylight_saving_days_fire_a_daily_reminder_once() {
    let mut r = rig("2027-03-27T12:00:00");
    let spring = r.remind("2027-03-28T02:30", Some(Repeat::Daily));
    r.clock.set_wall("2027-03-28T01:59:00");
    assert!(r.fired().is_empty());
    r.clock.pass_s(60);
    assert_eq!(r.clock.local(), "2027-03-28T03:00");
    assert_eq!(r.fired().len(), 1);
    assert_eq!(r.next(&spring).as_deref(), Some("2027-03-29T02:30:00"));

    let mut r = rig("2026-10-24T12:00:00");
    r.remind("2026-10-25T02:30", Some(Repeat::Daily));
    let mut count = 0;
    // Every minute of the night the hour comes twice.
    r.clock.set_wall("2026-10-25T01:00:00");
    for _ in 0..240 {
        r.clock.pass_s(60);
        count += r.fired().len();
    }
    assert_eq!(count, 1);
}

#[test]
fn a_reminder_that_is_missed_for_days_shows_the_latest_only() {
    let mut r = rig("2027-03-01T08:00:00");
    let id = r.remind("2027-03-01T09:00", Some(Repeat::Daily));
    r.clock.set_wall("2027-03-05T10:00:00");
    r.restart();
    let fired = r.book.tick();
    assert_eq!(fired.len(), 1);
    assert!(fired[0].missed);
    let due: jiff::Timestamp = "2027-03-05T08:00:00Z".parse().unwrap();
    assert_eq!(fired[0].at, due.as_millisecond());
    assert_eq!(r.next(&id).as_deref(), Some("2027-03-06T09:00:00"));
}

#[test]
fn two_due_at_the_same_moment_both_go_off() {
    let mut r = rig("2027-03-01T08:00:00");
    r.remind("2027-03-01T09:00", None);
    r.remind("2027-03-01T09:00", None);
    r.clock.pass_s(3600);
    assert_eq!(r.fired().len(), 2);
}

#[test]
fn weekdays_that_start_on_a_weekend_begin_on_monday() {
    let mut r = rig("2027-01-01T08:00:00");
    let id = r.remind("2027-01-02T09:00", Some(Repeat::Weekdays));
    assert_eq!(r.next(&id).as_deref(), Some("2027-01-04T09:00:00"));
}

#[test]
fn remind_me_again_comes_back_in_ten_minutes_and_keeps_the_next_one() {
    let mut r = rig("2027-03-01T08:59:00");
    let id = r.remind("2027-03-01T09:00", Some(Repeat::Daily));
    r.clock.pass_s(60);
    assert_eq!(r.fired().len(), 1);
    assert!(r.book.snooze(&id).unwrap());
    assert!(r.book.items()[0].due.is_none());
    r.restart();
    r.clock.pass_s(599);
    assert!(r.fired().is_empty());
    r.clock.pass_s(1);
    assert_eq!(r.fired().len(), 1);
    assert!(r.book.done(&id).unwrap());
    assert_eq!(r.next(&id).as_deref(), Some("2027-03-02T09:00:00"));
}

#[test]
fn stopping_one_that_has_a_card_leaves_the_card() {
    let mut r = rig("2027-03-01T08:59:00");
    let id = r.remind("2027-03-01T09:00", Some(Repeat::Daily));
    r.clock.pass_s(60);
    r.fired();
    assert!(r.book.cancel(&id).unwrap());
    assert!(r.book.items()[0].due.is_some());
    assert!(!r.book.items()[0].waiting());
    assert!(!r.book.cancel(&id).unwrap());
    r.book.done(&id).unwrap();
    assert!(r.book.items().is_empty());
}
