//! What the system notifications say when some go off.

use jiff::tz::TimeZone;

use super::firing::Fired;
use crate::notify::note::Note;

/// More than this at once, after sleep or a start, are told as one.
const APART: usize = 3;

pub fn notes(fired: &[Fired], zone: &TimeZone) -> Vec<Note> {
    if fired.len() > APART {
        let title = format!("{} reminders are due", fired.len());
        return vec![Note::reminder(&title, "Open SAYA to see them.", "")];
    }
    fired
        .iter()
        .map(|one| {
            let title = if one.text.is_empty() {
                "Timer finished"
            } else {
                &one.text
            };
            Note::reminder(title, &body(one, zone), &one.id)
        })
        .collect()
}

fn body(one: &Fired, zone: &TimeZone) -> String {
    if !one.missed {
        return "Due now".into();
    }
    match jiff::Timestamp::from_millisecond(one.at) {
        Ok(at) => {
            let local = zone.to_datetime(at);
            format!(
                "Missed. It was due on {}.",
                local.strftime("%-d %B at %H:%M")
            )
        }
        Err(_) => "Missed".into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fired(id: &str, text: &str, missed: bool) -> Fired {
        let at: jiff::Timestamp = "2027-03-01T08:00:00Z".parse().unwrap();
        Fired {
            id: id.into(),
            text: text.into(),
            chat: None,
            at: at.as_millisecond(),
            missed,
        }
    }

    fn said(fired: &[Fired]) -> Vec<(String, String, String)> {
        let zone = TimeZone::get("Europe/Berlin").unwrap();
        notes(fired, &zone)
            .into_iter()
            .map(|n| {
                assert!(n.reminder);
                (n.title, n.body, n.session_id)
            })
            .collect()
    }

    fn all(title: &str, body: &str, id: &str) -> (String, String, String) {
        (title.into(), body.into(), id.into())
    }

    #[test]
    fn each_says_what_it_is_for_and_when_a_missed_one_was_due() {
        assert_eq!(
            said(&[fired("r1", "stretch", false), fired("r2", "", true)]),
            [
                all("stretch", "Due now", "r1"),
                all(
                    "Timer finished",
                    "Missed. It was due on 1 March at 09:00.",
                    "r2"
                ),
            ]
        );
    }

    #[test]
    fn many_at_once_are_one_notification() {
        let many: Vec<Fired> = (0..5).map(|n| fired(&format!("r{n}"), "x", true)).collect();
        assert_eq!(
            said(&many),
            [all("5 reminders are due", "Open SAYA to see them.", "")]
        );
        assert_eq!(said(&many[..3]).len(), 3);
    }
}
