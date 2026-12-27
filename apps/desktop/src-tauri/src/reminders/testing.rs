//! A clock the tests turn by hand.

use std::sync::Mutex;

use jiff::tz::TimeZone;

use super::clock::Clock;

pub struct Fake(Mutex<(i64, u64, String)>);

impl Fake {
    /// Starts at a local time in a named zone.
    pub fn at(local: &str, zone: &str) -> Self {
        let fake = Self(Mutex::new((0, 1_000_000, zone.to_string())));
        fake.set_wall(local);
        fake
    }

    /// Time goes by, awake or asleep: both clocks move.
    pub fn pass_ms(&self, ms: i64) {
        let mut now = self.0.lock().unwrap();
        now.0 += ms;
        now.1 += u64::try_from(ms).unwrap();
    }

    pub fn pass_s(&self, seconds: i64) {
        self.pass_ms(seconds * 1000);
    }

    /// Someone sets the wall clock: the time since boot does not move.
    pub fn set_wall(&self, local: &str) {
        let zone = self.zone();
        let at: jiff::civil::DateTime = local.parse().unwrap();
        self.0.lock().unwrap().0 = at.to_zoned(zone).unwrap().timestamp().as_millisecond();
    }

    pub fn travel_to(&self, zone: &str) {
        self.0.lock().unwrap().2 = zone.to_string();
    }

    /// What the wall shows now, to the minute.
    pub fn local(&self) -> String {
        let ts = jiff::Timestamp::from_millisecond(self.now_ms()).unwrap();
        self.zone()
            .to_datetime(ts)
            .strftime("%Y-%m-%dT%H:%M")
            .to_string()
    }
}

impl Clock for Fake {
    fn now_ms(&self) -> i64 {
        self.0.lock().unwrap().0
    }

    fn awake_ms(&self) -> u64 {
        self.0.lock().unwrap().1
    }

    fn zone(&self) -> TimeZone {
        TimeZone::get(&self.0.lock().unwrap().2).unwrap()
    }
}
