//! What a notification may carry.

use crate::error::AppError;

pub const MAX_TITLE: usize = 120;
pub const MAX_BODY: usize = 240;
pub const MAX_ID: usize = 200;

/// A notification as the webview asked for it, bounded and stripped of control characters.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Note {
    pub title: String,
    pub body: String,
    pub session_id: String,
    /// A reminder's: it has the system's sound, a click opens the reminder, and `session_id`
    /// is the reminder's id (empty when it stands for several).
    pub reminder: bool,
}

fn bounded(text: &str, max: usize) -> String {
    text.chars()
        .filter(|c| !c.is_control())
        .take(max)
        .collect::<String>()
        .trim()
        .to_string()
}

impl Note {
    pub fn clean(title: &str, body: &str, session_id: &str) -> Result<Self, AppError> {
        let id_ok = !session_id.is_empty()
            && session_id.chars().count() <= MAX_ID
            && !session_id.chars().any(char::is_control);
        if !id_ok {
            return Err(AppError::Denied("invalid chat id".into()));
        }
        let title = bounded(title, MAX_TITLE);
        Ok(Self {
            title: if title.is_empty() {
                "SAYA".into()
            } else {
                title
            },
            body: bounded(body, MAX_BODY),
            session_id: session_id.to_string(),
            reminder: false,
        })
    }

    pub fn reminder(title: &str, body: &str, id: &str) -> Self {
        Self {
            title: bounded(title, MAX_TITLE),
            body: bounded(body, MAX_BODY),
            session_id: id.to_string(),
            reminder: true,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_chat_id_exactly_and_bounds_the_text() {
        let note = Note::clean("  Fix the table \n", "site · Finished", "past-3").unwrap();
        assert_eq!(note.title, "Fix the table");
        assert_eq!(note.session_id, "past-3");
        let long = Note::clean(&"t".repeat(500), &"b".repeat(500), "s").unwrap();
        assert_eq!(long.title.chars().count(), MAX_TITLE);
        assert_eq!(long.body.chars().count(), MAX_BODY);
        assert_eq!(Note::clean("", "x", "s").unwrap().title, "SAYA");
        assert_eq!(
            Note::clean("a\u{0}b\u{7}", "c\nd", "s").unwrap().title,
            "ab"
        );
    }

    #[test]
    fn refuses_an_empty_overlong_or_control_chat_id() {
        for id in ["", &"x".repeat(MAX_ID + 1), "a\nb", "a\u{0}"] {
            assert!(matches!(
                Note::clean("t", "b", id),
                Err(AppError::Denied(_))
            ));
        }
        assert!(Note::clean("t", "b", &"x".repeat(MAX_ID)).is_ok());
    }
}
