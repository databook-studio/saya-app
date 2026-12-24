//! What an update source has to be before the app uses it.

use serde_json::Value;

/// What the committed public key starts with until the real one replaces it
/// (docs/releasing.md). `build.rs` refuses to publish with it.
pub const PLACEHOLDER: &str = "NOT-A-KEY";

const MAX_LINK: usize = 500;

/// The only site a release link may point at.
const SITE: &str = "https://saya.databookstudio.com/";

/// True when the `plugins.updater` config names a real key and somewhere to look.
pub fn configured(updater: Option<&Value>) -> bool {
    let Some(updater) = updater else {
        return false;
    };
    let key = updater["pubkey"].as_str().unwrap_or_default();
    let endpoints = updater["endpoints"].as_array().map_or(0, Vec::len);
    !key.is_empty() && !key.starts_with(PLACEHOLDER) && endpoints > 0
}

/// The release notes field as a link: one page of our own site and nothing else.
pub fn notes_link(notes: Option<&str>) -> Option<String> {
    let link = notes?.trim();
    let plain = link.starts_with(SITE)
        && link.len() <= MAX_LINK
        && !link.chars().any(|c| c.is_whitespace() || c.is_control());
    plain.then(|| link.to_owned())
}

/// Whether the package may be fetched from an address with this scheme. Plain http only when
/// the build's own config allows it, which only a local proof build does.
pub fn may_download(scheme: &str, insecure_allowed: bool) -> bool {
    scheme == "https" || (insecure_allowed && scheme == "http")
}

#[cfg(test)]
#[path = "policy_tests.rs"]
mod tests;
