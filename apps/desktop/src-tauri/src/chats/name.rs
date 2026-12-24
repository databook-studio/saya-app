//! The names of chat folders: the day it was made (UTC) and a few random letters.

use std::hash::{BuildHasher, Hasher, RandomState};
use std::time::{SystemTime, UNIX_EPOCH};

pub fn fresh() -> String {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_or(0, |d| d.as_secs());
    // Seeded at random by the system for each value.
    let mut hasher = RandomState::new().build_hasher();
    hasher.write_u64(secs);
    let (year, month, day) = date((secs / 86_400) as i64);
    format!(
        "{year:04}-{month:02}-{day:02}-{:08x}",
        hasher.finish() as u32
    )
}

/// Whether `name` has the shape `fresh` gives: `YYYY-MM-DD-` and eight hex digits.
pub fn ours(name: &str) -> bool {
    let bytes = name.as_bytes();
    bytes.len() == 19
        && bytes.iter().enumerate().all(|(i, b)| match i {
            4 | 7 | 10 => *b == b'-',
            0..10 => b.is_ascii_digit(),
            _ => matches!(b, b'0'..=b'9' | b'a'..=b'f'),
        })
}

/// The civil date of a day counted from 1970-01-01.
fn date(days: i64) -> (i64, u32, u32) {
    // Howard Hinnant's `civil_from_days`: years that start in March.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let of_era = z.rem_euclid(146_097);
    let year = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * year + year / 4 - year / 100);
    let march = (5 * of_year + 2) / 153;
    let day = (of_year - (153 * march + 2) / 5 + 1) as u32;
    let month = (if march < 10 { march + 3 } else { march - 9 }) as u32;
    (era * 400 + year + i64::from(month <= 2), month, day)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_fresh_name_is_one_of_ours_and_no_two_are_alike() {
        let (a, b) = (fresh(), fresh());
        assert!(ours(&a), "{a}");
        assert_ne!(a, b);
    }

    #[test]
    fn nothing_else_is_taken_for_one() {
        for name in [
            "",
            "..",
            "2026-01-02",
            "2026-01-02-zzzzzzzz",
            "2026-01-02-0000000",
            "2026-01-02-000000000",
            "20260102--00000000",
            "../2026-01-02-00000000",
        ] {
            assert!(!ours(name), "{name}");
        }
        assert!(ours("2026-01-02-0a1b2c3d"));
    }

    #[test]
    fn days_become_dates() {
        assert_eq!(date(0), (1970, 1, 1));
        assert_eq!(date(59), (1970, 3, 1));
        assert_eq!(date(11_016), (2000, 2, 29));
        assert_eq!(date(20_812), (2026, 12, 25));
    }
}
