//! Line framing and the bounded stderr ring. No ACP parsing: lines pass through unchanged.

use std::collections::VecDeque;

use crate::error::AppError;

/// Longest line read from the engine, matching the client's limit.
pub const MAX_LINE_BYTES: usize = 1024 * 1024;
/// Longest line written to it, matching the client's `MAX_REQUEST_BYTES`: the client keeps to
/// what the engine says it reads, 1 MiB unless it advertises more.
pub const MAX_REQUEST_BYTES: usize = 16 * 1024 * 1024;
/// Stderr lines kept for diagnostics.
pub const STDERR_MAX_LINES: usize = 200;
/// Each kept stderr line is cut to this many bytes.
pub const STDERR_MAX_LINE_BYTES: usize = 2048;

#[derive(Debug, PartialEq, Eq)]
pub enum IncomingLine {
    Line(String),
    TooLong,
    NotUtf8,
}

/// Frames one stdout record: strips the line ending and enforces the size cap.
pub fn frame_incoming(mut bytes: Vec<u8>) -> IncomingLine {
    while matches!(bytes.last(), Some(b'\n' | b'\r')) {
        bytes.pop();
    }
    if bytes.len() > MAX_LINE_BYTES {
        return IncomingLine::TooLong;
    }
    match String::from_utf8(bytes) {
        Ok(line) => IncomingLine::Line(line),
        Err(_) => IncomingLine::NotUtf8,
    }
}

/// Checks a line the frontend wants to send and returns the bytes to write (with `\n`).
pub fn frame_outgoing(line: &str) -> Result<Vec<u8>, AppError> {
    if line.is_empty() {
        return Err(AppError::InvalidLine("empty line".into()));
    }
    if line.len() > MAX_REQUEST_BYTES {
        return Err(AppError::InvalidLine("line exceeds the size limit".into()));
    }
    if line.contains(['\n', '\r']) {
        return Err(AppError::InvalidLine("line contains a line break".into()));
    }
    let mut out = Vec::with_capacity(line.len() + 1);
    out.extend_from_slice(line.as_bytes());
    out.push(b'\n');
    Ok(out)
}

const SECRET_NAMES: [&str; 7] = [
    "key",
    "token",
    "secret",
    "password",
    "passwd",
    "authorization",
    "credential",
];
const SECRET_PREFIXES: [&str; 6] = ["sk-", "sk_", "ghp_", "xox", "AIza", "eyJ"];
const REDACTED: &str = "[redacted]";

fn looks_secret(word: &str) -> bool {
    SECRET_PREFIXES.iter().any(|p| word.starts_with(p)) && word.len() >= 12
}

fn name_is_secret(name: &str) -> bool {
    let lower = name.to_ascii_lowercase();
    SECRET_NAMES.iter().any(|n| lower.contains(n))
}

/// Masks credential-looking values in one stderr line. Total: any input yields a string.
/// It keeps names (`OPENAI_API_KEY is not set`) so setup hints stay readable and removes
/// values (`KEY=abc`, `Bearer abc`, `sk-…`).
pub fn redact(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut mask_next = false;
    let mut mask_rest = false;
    let mut first = true;
    for word in line.split(' ') {
        if !first {
            out.push(' ');
        }
        first = false;
        if mask_rest && !word.is_empty() {
            out.push_str(REDACTED);
            continue;
        }
        if mask_next && !word.is_empty() {
            out.push_str(REDACTED);
            mask_next = false;
            continue;
        }
        if word.eq_ignore_ascii_case("authorization:") {
            out.push_str(word);
            mask_rest = true;
            continue;
        }
        if word.eq_ignore_ascii_case("bearer") {
            out.push_str(word);
            mask_next = true;
            continue;
        }
        if word.strip_suffix([':', '=']).is_some_and(name_is_secret) {
            out.push_str(word);
            mask_next = true;
            continue;
        }
        if let Some(split) = word.find(['=', ':']) {
            let (name, rest) = word.split_at(split);
            let value = &rest[1..];
            if name_is_secret(name) && !value.is_empty() {
                out.push_str(name);
                out.push_str(&rest[..1]);
                out.push_str(REDACTED);
                continue;
            }
        }
        if looks_secret(word.trim_matches(|c: char| !c.is_alphanumeric() && c != '-' && c != '_')) {
            out.push_str(REDACTED);
        } else {
            out.push_str(word);
        }
    }
    out
}

fn truncate_on_boundary(text: &str, max: usize) -> &str {
    if text.len() <= max {
        return text;
    }
    let mut end = max;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    &text[..end]
}

/// The most recent stderr lines, redacted and bounded. Old lines fall off the front.
#[derive(Debug, Default)]
pub struct StderrRing {
    lines: VecDeque<String>,
}

impl StderrRing {
    pub fn push(&mut self, raw: &str) -> String {
        let redacted = redact(truncate_on_boundary(raw.trim_end(), STDERR_MAX_LINE_BYTES));
        if self.lines.len() == STDERR_MAX_LINES {
            self.lines.pop_front();
        }
        self.lines.push_back(redacted.clone());
        redacted
    }

    pub fn snapshot(&self) -> Vec<String> {
        self.lines.iter().cloned().collect()
    }

    pub fn clear(&mut self) {
        self.lines.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_line_endings_and_accepts_text() {
        assert_eq!(
            frame_incoming(b"{\"a\":1}\r\n".to_vec()),
            IncomingLine::Line("{\"a\":1}".into())
        );
        assert_eq!(
            frame_incoming(b"x".to_vec()),
            IncomingLine::Line("x".into())
        );
        assert_eq!(
            frame_incoming(Vec::new()),
            IncomingLine::Line(String::new())
        );
    }

    #[test]
    fn caps_incoming_lines_exactly_at_the_limit() {
        assert!(matches!(
            frame_incoming(vec![b'a'; MAX_LINE_BYTES]),
            IncomingLine::Line(_)
        ));
        assert_eq!(
            frame_incoming(vec![b'a'; MAX_LINE_BYTES + 1]),
            IncomingLine::TooLong
        );
    }

    #[test]
    fn rejects_non_utf8() {
        assert_eq!(frame_incoming(vec![0xff, 0xfe]), IncomingLine::NotUtf8);
    }

    #[test]
    fn outgoing_lines_are_validated_and_terminated() {
        assert_eq!(frame_outgoing("{}").unwrap(), b"{}\n");
        assert!(frame_outgoing("").is_err());
        assert!(frame_outgoing("a\nb").is_err());
        assert!(frame_outgoing("a\rb").is_err());
        assert!(frame_outgoing(&"a".repeat(MAX_REQUEST_BYTES + 1)).is_err());
        // An engine that advertises a longer request than 1 MiB is sent one.
        assert!(frame_outgoing(&"a".repeat(MAX_LINE_BYTES + 1)).is_ok());
        assert!(frame_outgoing(&"a".repeat(MAX_REQUEST_BYTES)).is_ok());
    }

    #[test]
    fn ring_keeps_the_newest_lines_only() {
        let mut ring = StderrRing::default();
        for i in 0..STDERR_MAX_LINES + 5 {
            ring.push(&format!("line {i}"));
        }
        let lines = ring.snapshot();
        assert_eq!(lines.len(), STDERR_MAX_LINES);
        assert_eq!(lines[0], "line 5");
        assert_eq!(
            lines.last().unwrap(),
            &format!("line {}", STDERR_MAX_LINES + 4)
        );
        ring.clear();
        assert!(ring.snapshot().is_empty());
    }

    #[test]
    fn ring_truncates_long_lines_on_a_char_boundary() {
        let mut ring = StderrRing::default();
        let kept = ring.push(&"é".repeat(STDERR_MAX_LINE_BYTES));
        assert!(kept.len() <= STDERR_MAX_LINE_BYTES);
        assert!(kept.chars().all(|c| c == 'é'));
    }

    #[test]
    fn redacts_values_but_keeps_setup_hints() {
        assert_eq!(
            redact("OPENAI_API_KEY is not set"),
            "OPENAI_API_KEY is not set"
        );
        assert_eq!(redact("API_KEY=abcdef12345"), "API_KEY=[redacted]");
        assert_eq!(
            redact("header Authorization: Bearer abc.def"),
            "header Authorization: [redacted] [redacted]"
        );
        assert_eq!(
            redact("sent Bearer abc.def now"),
            "sent Bearer [redacted] now"
        );
        assert_eq!(
            redact("using sk-abcdefghijklmnop for auth"),
            "using [redacted] for auth"
        );
        assert_eq!(redact("token: hunter2"), "token: [redacted]");
        assert_eq!(redact("plain message"), "plain message");
    }

    #[test]
    fn redact_is_total_on_hostile_input() {
        for input in [
            "",
            " ",
            "=",
            ":",
            "key=",
            "Bearer",
            "Bearer ",
            "authorization:",
            "日本語=鍵 トークン:値",
            "\u{0}\u{1}=\u{7f}",
            "sk-",
            "é=é key=é",
        ] {
            let _ = redact(input);
        }
        let long = "key=".repeat(10_000);
        assert!(!redact(&long).contains("key=a"));
    }
}
