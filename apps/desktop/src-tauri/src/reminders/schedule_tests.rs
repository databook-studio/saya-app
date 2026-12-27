use super::*;

fn at(text: &str) -> DateTime {
    text.parse().unwrap()
}

fn zone(name: &str) -> TimeZone {
    TimeZone::get(name).unwrap()
}

/// The local time an instant shows as.
fn shown(ms: i64, zone: &TimeZone) -> String {
    let ts = jiff::Timestamp::from_millisecond(ms).unwrap();
    zone.to_datetime(ts).strftime("%Y-%m-%dT%H:%M").to_string()
}

fn series(start: &str, repeat: Repeat, count: usize) -> Vec<String> {
    let day = at(start).day();
    let mut now = at(start);
    (0..count)
        .map(|_| {
            now = after(now, repeat, day).unwrap();
            now.strftime("%Y-%m-%dT%H:%M").to_string()
        })
        .collect()
}

#[test]
fn a_time_skipped_by_daylight_saving_is_the_next_minute_that_exists() {
    let berlin = zone("Europe/Berlin");
    let ms = instant(at("2026-03-29T02:30:00"), &berlin).unwrap();
    assert_eq!(shown(ms, &berlin), "2026-03-29T03:00");
    let ordinary = instant(at("2026-03-29T09:00:00"), &berlin).unwrap();
    assert_eq!(shown(ordinary, &berlin), "2026-03-29T09:00");
}

#[test]
fn a_time_that_comes_twice_is_the_first_one() {
    let berlin = zone("Europe/Berlin");
    let ms = instant(at("2026-10-25T02:30:00"), &berlin).unwrap();
    let first: jiff::Timestamp = "2026-10-25T00:30:00Z".parse().unwrap();
    assert_eq!(ms, first.as_millisecond());
}

#[test]
fn daily_weekly_and_weekdays() {
    assert_eq!(
        series("2026-12-31T09:00:00", Repeat::Daily, 2),
        ["2027-01-01T09:00", "2027-01-02T09:00"]
    );
    assert_eq!(
        series("2026-12-28T09:00:00", Repeat::Weekly, 1),
        ["2027-01-04T09:00"]
    );
    // 2027-01-01 is a Friday: the next weekday is the Monday.
    assert_eq!(
        series("2027-01-01T09:00:00", Repeat::Weekdays, 2),
        ["2027-01-04T09:00", "2027-01-05T09:00"]
    );
}

#[test]
fn monthly_on_the_29th_to_31st_uses_the_last_day_and_returns() {
    assert_eq!(
        series("2027-01-31T08:00:00", Repeat::Monthly, 4),
        [
            "2027-02-28T08:00",
            "2027-03-31T08:00",
            "2027-04-30T08:00",
            "2027-05-31T08:00"
        ]
    );
    assert_eq!(
        series("2027-01-29T08:00:00", Repeat::Monthly, 2),
        ["2027-02-28T08:00", "2027-03-29T08:00"]
    );
    // A leap year keeps its 29th.
    assert_eq!(
        series("2028-01-30T08:00:00", Repeat::Monthly, 1),
        ["2028-02-29T08:00"]
    );
    assert_eq!(
        series("2028-02-29T08:00:00", Repeat::Monthly, 1),
        ["2028-03-29T08:00"]
    );
    assert_eq!(
        series("2028-02-28T08:00:00", Repeat::Daily, 2),
        ["2028-02-29T08:00", "2028-03-01T08:00"]
    );
}
