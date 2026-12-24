use serde_json::{Value, json};

use super::*;

const ENDPOINT: &str = "https://example.invalid/latest.json";

fn committed() -> Value {
    serde_json::from_str(include_str!("../../tauri.conf.json")).unwrap()
}

#[test]
fn nothing_is_checked_without_a_real_key_and_an_address() {
    let real = json!({ "pubkey": "dW50cnVzdGVk", "endpoints": [ENDPOINT] });
    assert!(configured(Some(&real)));
    for broken in [
        json!({ "pubkey": "NOT-A-KEY see docs", "endpoints": [ENDPOINT] }),
        json!({ "pubkey": "", "endpoints": [ENDPOINT] }),
        json!({ "pubkey": "dW50cnVzdGVk", "endpoints": [] }),
        json!({ "pubkey": "dW50cnVzdGVk" }),
    ] {
        assert!(!configured(Some(&broken)), "{broken}");
    }
    assert!(!configured(None));
}

#[test]
fn what_changed_is_a_page_on_our_own_domain_or_nothing() {
    let link = "https://saya.databookstudio.com/releases/v0.1.1/";
    assert_eq!(notes_link(Some(&format!(" {link}\n"))), Some(link.into()));
    for other in [
        "http://saya.databookstudio.com/x",
        "https://saya.databookstudio.com.evil.invalid/x",
        "https://saya.databookstudio.com@evil.invalid/x",
        "https://example.invalid/releases/v0.1.1",
        "javascript:alert(1)",
        "Fixed things. https://saya.databookstudio.com/x",
        "",
    ] {
        assert_eq!(notes_link(Some(other)), None, "{other}");
    }
    let long = format!("https://saya.databookstudio.com/{}", "a".repeat(600));
    assert_eq!(notes_link(Some(&long)), None);
    assert_eq!(notes_link(None), None);
}

/// Baked into every copy that ships: our own domain, the beta channel, and no second address.
#[test]
fn the_committed_feed_is_the_beta_channel_on_our_domain() {
    assert_eq!(
        committed()["plugins"]["updater"]["endpoints"],
        json!(["https://saya.databookstudio.com/updates/beta/latest.json"])
    );
}

#[test]
fn an_update_is_fetched_over_https_only() {
    assert!(may_download("https", false));
    assert!(!may_download("http", false));
    assert!(!may_download("file", false));
    assert!(may_download("http", true), "a local proof build says so");
    assert!(!may_download("file", true));
}

/// The release config: versions are signed, and nothing turns the transport checks off.
#[test]
fn the_committed_config_is_strict() {
    let updater = &committed()["plugins"]["updater"];
    assert_eq!(updater["requireSignedVersion"], json!(true));
    let text = updater.to_string();
    assert!(!text.contains("dangerous"), "{text}");
    assert!(!text.contains("allowDowngrades"), "{text}");
}
