//! What may be used as the system-wide shortcut, and how one is replaced by another.

/// Suggested when recording: three modifiers and Space. No desktop uses it by default, and no
/// keyboard layout types a character with it.
pub const SUGGESTED: &str = "Control+Alt+Shift+Space";

#[derive(Debug, PartialEq, Eq)]
pub enum Refusal {
    /// Not a key combination SAYA understands.
    Unknown,
    /// Without a modifier besides Shift it would take ordinary typing away.
    NoModifier,
    /// The system, or another app, would not give it.
    Taken,
}

/// Held keys, in the order they are spelled.
const MODIFIERS: [&str; 4] = ["Control", "Alt", "Shift", "Super"];

/// Keys that may end a combination, by their `KeyboardEvent.code`, besides letters, digits and
/// function keys. Escape and Tab stay out: they leave the recorder and move the focus.
const NAMED: [&str; 26] = [
    "Space",
    "Enter",
    "Backspace",
    "Delete",
    "Insert",
    "Home",
    "End",
    "PageUp",
    "PageDown",
    "ArrowUp",
    "ArrowDown",
    "ArrowLeft",
    "ArrowRight",
    "Backquote",
    "Minus",
    "Equal",
    "BracketLeft",
    "BracketRight",
    "Backslash",
    "Semicolon",
    "Quote",
    "Comma",
    "Period",
    "Slash",
    "NumpadAdd",
    "NumpadSubtract",
];

fn key(code: &str) -> bool {
    let single = |prefix: &str, fits: fn(char) -> bool| {
        code.strip_prefix(prefix).is_some_and(|rest| {
            let mut chars = rest.chars();
            chars.next().is_some_and(fits) && chars.next().is_none()
        })
    };
    let function = code
        .strip_prefix('F')
        .and_then(|n| n.parse::<u8>().ok().filter(|v| v.to_string() == n))
        .is_some_and(|n| (1..=24).contains(&n));
    function
        || single("Key", |c| c.is_ascii_uppercase())
        || single("Digit", |c| c.is_ascii_digit())
        || NAMED.contains(&code)
}

/// The combination in its one spelling: modifiers in a fixed order, then the key's code.
pub fn parse(text: &str) -> Result<String, Refusal> {
    let mut parts: Vec<&str> = text.split('+').collect();
    let last = parts.pop().ok_or(Refusal::Unknown)?;
    let code = if last.eq_ignore_ascii_case("space") {
        "Space"
    } else {
        last
    };
    if !key(code) {
        return Err(Refusal::Unknown);
    }
    let mut held = [false; MODIFIERS.len()];
    for part in parts {
        let at = MODIFIERS
            .iter()
            .position(|name| name.eq_ignore_ascii_case(part))
            .ok_or(Refusal::Unknown)?;
        if std::mem::replace(&mut held[at], true) {
            return Err(Refusal::Unknown);
        }
    }
    if !(held[0] || held[1] || held[3]) {
        return Err(Refusal::NoModifier);
    }
    let mut spelled: Vec<&str> = MODIFIERS
        .iter()
        .zip(held)
        .filter_map(|(name, on)| on.then_some(*name))
        .collect();
    spelled.push(code);
    Ok(spelled.join("+"))
}

/// Registers and releases system-wide shortcuts.
pub trait Registrar {
    fn register(&self, shortcut: &str) -> Result<(), ()>;
    fn unregister(&self, shortcut: &str);
}

/// Replaces `old` with `new`. When `new` is refused `old` stays as it was.
pub fn replace(
    registrar: &dyn Registrar,
    old: Option<&str>,
    new: Option<&str>,
) -> Result<Option<String>, Refusal> {
    let new = new.map(parse).transpose()?;
    if new.as_deref() == old {
        return Ok(new);
    }
    if let Some(new) = &new {
        registrar.register(new).map_err(|()| Refusal::Taken)?;
    }
    if let Some(old) = old {
        registrar.unregister(old);
    }
    Ok(new)
}

#[cfg(test)]
#[path = "shortcut_tests.rs"]
mod tests;
