//! The question a native dialog asks, written from the engine's own plan answer.

use serde_json::Value;

use super::address::{self, Pair};
use crate::shown;

/// Arguments listed one by one; more are counted, never silently dropped.
const MAX_ARGS: usize = 20;
const WIDTH: usize = 160;

fn text(value: &Value) -> String {
    shown::text(value.as_str().unwrap_or("(not stated)"), WIDTH)
}

fn key(out: &mut String, row: &Value, label: &str) {
    let from = match row["from"].as_str() {
        Some("keyring") => "the stored key",
        Some("env") => "the environment variable",
        _ => "a key from",
    };
    out.push_str(&format!("{label}: {from} {}", text(&row["key"])));
    if row["ownKey"] != true {
        out.push_str("\n  NOT THIS SERVER'S OWN KEY. It may be used elsewhere too.");
    }
    out.push('\n');
}

fn keys(out: &mut String, server: &Value, list: &str, label: &str) {
    for row in server[list].as_array().into_iter().flatten() {
        key(out, row, &format!("{label} {}", text(&row["name"])));
    }
}

/// What a program gets beyond its own variables. The engine says which are the usual system
/// settings; every other one is named.
fn given(out: &mut String, server: &Value) {
    let names = |list: &str| server[list].as_array().cloned().unwrap_or_default();
    let usual = names("usualSettings");
    let (known, others): (Vec<Value>, Vec<Value>) = names("alsoPassed")
        .into_iter()
        .partition(|name| usual.contains(name));
    if !known.is_empty() {
        out.push_str("Also given: the usual system settings\n");
    }
    for name in others.iter().take(MAX_ARGS) {
        out.push_str(&format!("Also given: {}\n", text(name)));
    }
    if others.len() > MAX_ARGS {
        let more = others.len() - MAX_ARGS;
        out.push_str(&format!(
            "WARNING: {more} more variables are not listed here.\n"
        ));
    }
}

fn search(out: &mut String, change: &Value) {
    for row in change["changes"].as_array().into_iter().flatten() {
        let label = match row["path"].as_str() {
            Some("web_search.provider") => "Service",
            Some("web_search.endpoint") => "Address",
            Some("web_search.api_key") => "Key",
            _ => "Setting",
        };
        out.push_str(&format!("{label}: {}\n", text(&row["after"])));
    }
    out.push_str("Your search words, and the search key, can go to this service.\n");
}

fn named(out: &mut String, server: &Value) {
    out.push_str(&format!("Server: {}\n", text(&server["name"])));
    for warning in server["warnings"].as_array().into_iter().flatten() {
        let why = match warning["reason"].as_str() {
            Some("hidden-characters") => "has characters that cannot be seen",
            Some("non-ascii-letters") => "has letters that look like other letters",
            Some("hidden-secret") => "has a part that reads as a key, not shown here",
            _ => "should be read carefully",
        };
        out.push_str(&format!("WARNING: {} {why}.\n", text(&warning["field"])));
    }
}

fn address_of(out: &mut String, server: &Value) {
    out.push_str(&format!("Address: {}\n", text(&server["url"])));
    if server["encrypted"] != true {
        out.push_str("The connection is not encrypted.\n");
    }
}

/// The lines the engine says of a sign-in's hosts: few, each wide enough for all of it.
const MAX_SAID: usize = 6;
const SAID_WIDTH: usize = 300;

/// The question before the browser is opened for `server`, whose sign-in goes where the engine
/// `says`.
pub(super) fn sign_in(server: &Value, says: &[String]) -> (&'static str, String) {
    let mut body = String::new();
    named(&mut body, server);
    address_of(&mut body, server);
    if server["clientSecret"].is_object() {
        key(&mut body, &server["clientSecret"], "Sent to sign in");
    }
    for line in says.iter().take(MAX_SAID) {
        body.push_str(&format!("{}\n", shown::text(line, SAID_WIDTH)));
    }
    body.push_str(
        "\nSAYA will register itself there if asked to, and open your browser at the sign-in \
         page. Signing in lets SAYA use your account with this server.\n\n\
         Allow it only if you know where it comes from.",
    );
    ("Allow SAYA to sign in to this server?", body)
}

fn one(out: &mut String, server: &Value) {
    if server["kind"] == "search" {
        return search(out, server);
    }
    named(out, server);
    if server["kind"] == "web" {
        address_of(out, server);
        keys(out, server, "headers", "Header");
        if server["signIn"] == true {
            out.push_str("You sign in to it with your browser. SAYA asks again before that.\n");
        }
        out.push_str("Your questions and data can go to this address.\n");
        return;
    }
    out.push_str(&format!("Program: {}\n", text(&server["command"])));
    match server["foundAt"].as_str() {
        _ if server["found"] == false => out.push_str("Found at: not found on this computer\n"),
        Some(_) => out.push_str(&format!("Found at: {}\n", text(&server["foundAt"]))),
        None => out.push_str("Found at: used as written\n"),
    }
    if server["pathAdds"].is_string() {
        let adds = text(&server["pathAdds"]);
        out.push_str(&format!("Also put first on PATH: {adds}\n"));
    }
    let args = server["args"].as_array().cloned().unwrap_or_default();
    for (i, arg) in args.iter().take(MAX_ARGS).enumerate() {
        out.push_str(&format!("Argument {}: {}\n", i + 1, text(arg)));
    }
    if args.len() > MAX_ARGS {
        out.push_str(&format!(
            "WARNING: {} more arguments are not listed here.\n",
            args.len() - MAX_ARGS
        ));
    }
    out.push_str(&format!("Folder: {}\n", text(&server["folder"])));
    keys(out, server, "env", "Variable");
    given(out, server);
    out.push_str("This program runs on this computer with your rights.\n");
}

/// The dialog's title and body.
pub(super) fn question(servers: &[&Value], pairs: &[&Pair]) -> (&'static str, String) {
    let is = |kind: &str| servers.iter().all(|s| s["kind"] == kind);
    let title = if servers.is_empty() {
        "Send the key to this address?"
    } else if is("search") {
        "Allow SAYA to use this search service?"
    } else if is("web") {
        "Allow SAYA to use this server?"
    } else {
        "Allow SAYA to run this program?"
    };
    let mut body = String::new();
    for server in servers {
        one(&mut body, server);
        body.push('\n');
    }
    body.push_str(&address::words(pairs));
    body.push_str(if servers.is_empty() {
        "Allow it only if that address is yours or your provider's."
    } else {
        "Allow it only if you know where it comes from."
    });
    (title, body)
}
