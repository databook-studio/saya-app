//! Wall-clock rules: what a local time means in a zone, and which comes after which.

use jiff::ToSpan as _;
use jiff::civil::{DateTime, Weekday, date};
use jiff::tz::{AmbiguousOffset, TimeZone};

use super::item::Repeat;

/// When a local time happens, in milliseconds since 1970. A time the clocks skip is the next
/// minute that exists; a time they show twice is the first of the two.
pub fn instant(local: DateTime, zone: &TimeZone) -> Option<i64> {
    // No zone has skipped more than a day.
    let mut at = local;
    for _ in 0..=24 * 60 {
        let found = zone.to_ambiguous_zoned(at);
        if let AmbiguousOffset::Gap { .. } = found.offset() {
            at = at.checked_add(1.minute()).ok()?;
            continue;
        }
        return Some(found.earlier().ok()?.timestamp().as_millisecond());
    }
    None
}

/// The occurrence after `local`; a monthly one returns to `day` of the month.
pub fn after(local: DateTime, repeat: Repeat, day: i8) -> Option<DateTime> {
    match repeat {
        Repeat::Daily => local.checked_add(1.day()).ok(),
        Repeat::Weekly => local.checked_add(7.days()).ok(),
        Repeat::Weekdays => {
            let mut next = local.checked_add(1.day()).ok()?;
            while matches!(next.weekday(), Weekday::Saturday | Weekday::Sunday) {
                next = next.checked_add(1.day()).ok()?;
            }
            Some(next)
        }
        Repeat::Monthly => {
            let first = local.date().first_of_month().checked_add(1.month()).ok()?;
            let date = date(
                first.year(),
                first.month(),
                day.clamp(1, first.days_in_month()),
            );
            Some(date.to_datetime(local.time()))
        }
    }
}

#[cfg(test)]
#[path = "schedule_tests.rs"]
mod tests;
