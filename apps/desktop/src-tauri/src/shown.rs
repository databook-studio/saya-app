//! Text from a folder or a model, made fit to be shown in a native dialog: nothing in it is
//! invisible, nothing can push the rest out of sight, and what is left out is said.

/// Control, zero-width and text-direction characters.
fn hidden(c: char) -> bool {
    c.is_control()
        || matches!(c, '\u{ad}' | '\u{34f}' | '\u{61c}' | '\u{115f}' | '\u{1160}' | '\u{180e}'
            | '\u{200b}'..='\u{200f}' | '\u{2028}'..='\u{202e}' | '\u{2060}'..='\u{206f}'
            | '\u{3164}' | '\u{feff}' | '\u{ffa0}' | '\u{fff9}'..='\u{fffb}'
            | '\u{e0000}'..='\u{e007f}')
}

/// Hidden characters written out, and runs of white space counted instead of drawn.
fn written(value: &str) -> Vec<char> {
    let mut out = String::new();
    let mut run = Vec::new();
    let one = |out: &mut String, c: char| {
        if hidden(c) {
            out.push_str(&format!("\\u{{{:04x}}}", c as u32));
        } else {
            out.push(c);
        }
    };
    for c in value.chars().map(Some).chain([None]) {
        if let Some(space) = c.filter(|c| c.is_whitespace()) {
            run.push(space);
            continue;
        }
        if run.len() > 2 {
            out.push_str(&format!(" ⟨{} spaces⟩ ", run.len()));
        } else {
            run.iter().for_each(|space| one(&mut out, *space));
        }
        run.clear();
        if let Some(c) = c {
            one(&mut out, c);
        }
    }
    out.chars().collect()
}

/// `value` in full when it fits in `max` characters, else its start and end and its length.
pub fn text(value: &str, max: usize) -> String {
    let chars = written(value);
    if chars.len() <= max {
        return chars.into_iter().collect();
    }
    let half = max / 2;
    let start: String = chars[..half].iter().collect();
    let end: String = chars[chars.len() - half..].iter().collect();
    let length = value.chars().count();
    format!("{start} … {end} ({length} characters, too long to show)")
}

/// Whether `text` shows all of `value`.
pub fn fits(value: &str, max: usize) -> bool {
    written(value).len() <= max
}

/// `user:password@` taken out, only when the whole value is one address.
pub fn without_password(value: &str) -> String {
    let Some((scheme, rest)) = value.split_once("://") else {
        return value.to_string();
    };
    let plain = |c: char| c.is_ascii_alphanumeric() || "+-.".contains(c);
    if scheme.is_empty()
        || !scheme.chars().all(plain)
        || value.chars().any(|c| c.is_whitespace() || hidden(c))
    {
        return value.to_string();
    }
    let (authority, tail) = rest.split_at(rest.find('/').unwrap_or(rest.len()));
    match authority.rsplit_once('@') {
        Some((user, host))
            if user
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || "-._~%:+".contains(c)) =>
        {
            format!("{scheme}://{host}{tail}")
        }
        _ => value.to_string(),
    }
}

/// An address for a dialog.
pub fn address(value: &str, max: usize) -> String {
    text(&without_password(value), max)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_password_goes_only_from_a_value_that_is_one_address() {
        assert_eq!(
            without_password("https://me:t0k@h.example/r"),
            "https://h.example/r"
        );
        for kept in [
            "sh -c 'x://$(id)@h'",
            "x://$(id)@h",
            "https://h.example/a@b",
            "see https://me:p@h",
        ] {
            assert_eq!(without_password(kept), kept);
        }
    }

    #[test]
    fn nothing_is_invisible_or_out_of_sight() {
        assert_eq!(text("/w\n\u{202e}x", 80), "/w\\u{000a}\\u{202e}x");
        assert_eq!(text("a\n\n\n\nb", 80), "a ⟨4 spaces⟩ b");
        let long = text(&format!("start{}end", "x".repeat(500)), 40);
        assert!(long.starts_with("start") && long.contains("end"), "{long}");
        assert!(
            long.ends_with("(508 characters, too long to show)"),
            "{long}"
        );
        assert!(long.chars().count() < 90);
    }
}
