//! The question a native dialog asks about MCP servers, written from the engine's own statement.

use serde_json::Value;

use crate::shown;

/// Arguments listed one by one; more are counted, never silently dropped.
const MAX_ARGS: usize = 20;
const WIDTH: usize = 160;

fn text(value: &Value) -> String {
    shown::text(value.as_str().unwrap_or("(not stated)"), WIDTH)
}

fn keys(out: &mut String, server: &Value, list: &str, label: &str) {
    for row in server[list].as_array().into_iter().flatten() {
        let from = match row["from"].as_str() {
            Some("keyring") => "the stored key",
            Some("env") => "the environment variable",
            _ => "a key from",
        };
        out.push_str(&format!(
            "{label} {}: {from} {}",
            text(&row["name"]),
            text(&row["key"])
        ));
        if row["ownKey"] != true {
            out.push_str("\n  NOT THIS SERVER'S OWN KEY. It may be used elsewhere too.");
        }
        out.push('\n');
    }
}

fn one(out: &mut String, server: &Value) {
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
    if server["kind"] == "web" {
        out.push_str(&format!("Address: {}\n", text(&server["url"])));
        if server["encrypted"] != true {
            out.push_str("The connection is not encrypted.\n");
        }
        keys(out, server, "headers", "Header");
        out.push_str("Your questions and data can go to this address.\n");
        return;
    }
    out.push_str(&format!("Program: {}\n", text(&server["command"])));
    // Only a bare name is looked for; a path already says where it is.
    let path = server["command"]
        .as_str()
        .is_some_and(|c| c.contains(['/', '\\']));
    match server["foundAt"].as_str() {
        Some(_) => out.push_str(&format!("Found at: {}\n", text(&server["foundAt"]))),
        None if !path => out.push_str("Found at: not found yet\n"),
        None => {}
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
    out.push_str("This program runs on this computer with your rights.\n");
}

/// The dialog's title and body.
pub fn question(servers: &[&Value]) -> (&'static str, String) {
    let programs = servers.iter().any(|s| s["kind"] != "web");
    let title = if programs {
        "Allow SAYA to run this program?"
    } else {
        "Allow SAYA to use this server?"
    };
    let mut body = String::new();
    for server in servers {
        one(&mut body, server);
        body.push('\n');
    }
    body.push_str("Allow it only if you know where it comes from.");
    (title, body)
}
