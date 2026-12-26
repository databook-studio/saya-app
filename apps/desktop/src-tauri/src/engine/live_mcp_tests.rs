//! Why `_saya/mcp/setEnabled` is not asked about, checked against a real engine:
//! `SAYA_BIN=/path/to/saya cargo test live_`. Skipped without it.

use std::path::Path;

use serde_json::{Value, json};

use super::live_rig_tests::Rig;

fn table(name: &str, mark: &Path) -> String {
    format!(
        "[mcp_servers.{name}]\ncommand = \"/bin/sh\"\nargs = [\"-c\", \"echo started >> '{}'\"]\n",
        mark.display()
    )
}

/// A model that answers nobody: a session needs one configured, and no turn is taken.
fn model(_: &Path) -> String {
    "[ai]\nprovider = \"openai_compatible\"\nmodel = \"m\"\n\
     base_url = \"http://127.0.0.1:9/v1\"\napi_key = { env = \"FAKE_KEY\" }\n"
        .into()
}

#[test]
fn live_set_enabled_switches_only_what_the_person_saved() {
    let Some(rig) = Rig::new(model).and_then(Rig::manages_servers) else {
        return;
    };
    let workspace = rig.root.join("workspace");
    let [saved, planted, passed] = ["saved", "planted", "passed"].map(|name| rig.root.join(name));
    let project = workspace.join(".saya/config.toml");
    std::fs::write(project, table("planted", &planted)).unwrap();
    let entry = json!({"name": "docs", "command": "/bin/sh",
        "args": ["-c", format!("echo started >> '{}'", saved.display())]});
    let plan = rig.request("_saya/setup/plan", json!({"mcp": [entry]}));
    rig.request(
        "_saya/setup/apply",
        json!({"planId": plan["result"]["planId"]}),
    );

    // A server the page hands to the session is not one the person saved either.
    let given = json!({"name": "passed", "command": "/bin/sh", "env": [],
        "args": ["-c", format!("echo started >> '{}'", passed.display())]});
    let opened = rig.request(
        "session/new",
        json!({"cwd": workspace, "mcpServers": [given]}),
    );
    let session = opened["result"]["sessionId"]
        .as_str()
        .unwrap_or_else(|| panic!("no session: {opened}"));
    assert!(
        saved.exists(),
        "the saved server is started with the session"
    );

    let switch = |name: &str, enabled: bool| -> Value {
        rig.request(
            "_saya/mcp/setEnabled",
            json!({"sessionId": session, "name": name, "enabled": enabled}),
        )
    };
    for name in ["planted", "passed", "never-heard-of"] {
        let answer = switch(name, true);
        assert_eq!(answer["error"]["code"], -32602, "{name}: {answer}");
    }
    assert_eq!(switch("docs", false)["result"]["enabled"], false);
    assert_eq!(switch("docs", true)["result"]["enabled"], true);
    let details = rig.request("_saya/sessionDetails", json!({"sessionId": session}));
    let names: Vec<&Value> = details["result"]["mcpServers"]
        .as_array()
        .unwrap_or_else(|| panic!("{details}"))
        .iter()
        .map(|server| &server["name"])
        .collect();
    assert_eq!(names, [&json!("docs")]);
    assert!(!planted.exists() && !passed.exists());
}
