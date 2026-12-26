//! Signing in to a server: the app contacts an address and opens the browser, so the person
//! is asked each time, in the engine's words.

use serde_json::{Value, json};

use super::*;

fn team() -> Value {
    json!({"name": "team", "kind": "web", "url": "https://mcp.example.com/mcp",
        "reach": "internet", "encrypted": true, "signIn": true, "headers": [], "warnings": [],
        "digest": "d1", "layer": "user", "editable": true, "used": true,
        "signInState": "needed"})
}

fn listed(gate: &Gate, server: &Value) {
    let line = json!({"jsonrpc": "2.0", "id": 1, "result": {"servers": [server]}});
    gate.observe(1, &line.to_string());
}

fn call(method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": 8, "method": method, "params": params}).to_string()
}

fn sign_in() -> String {
    call("_saya/mcp/signIn", json!({"name": "team", "digest": "d1"}))
}

fn asked(gate: &Gate, line: &str) -> Question {
    match gate.check(1, line).expect("a message") {
        Verdict::Ask(question) => *question,
        other => panic!("not asked: {other:?}"),
    }
}

#[test]
fn signing_in_waits_for_a_yes_and_says_what_will_happen() {
    let gate = Gate::default();
    listed(&gate, &team());
    let question = asked(&gate, &sign_in());
    assert_eq!(question.title, "Allow SAYA to sign in to this server?");
    for part in [
        "Server: team\n",
        "Address: https://mcp.example.com/mcp\n",
        "open your browser",
        "page this server chooses",
        "register",
    ] {
        assert!(question.text.contains(part), "{part}: {}", question.text);
    }
    let line = gate.answer(question, true).expect("forwarded");
    assert!(line.contains("_saya/mcp/signIn"), "{line}");
}

#[test]
fn every_sign_in_is_asked_about_and_covers_nothing_else() {
    let gate = Gate::default();
    listed(&gate, &team());
    // A yes to use the server is not a yes to open the browser, nor the other way round.
    let test = call("_saya/mcp/test", json!({"name": "team", "digest": "d1"}));
    let question = asked(&gate, &sign_in());
    gate.answer(question, true).expect("forwarded");
    let question = asked(&gate, &test);
    gate.answer(question, true).expect("forwarded");
    let question = asked(&gate, &sign_in());
    let refused = gate.answer(question, false).expect_err("refused");
    assert!(refused.expect("an answer").contains("did not allow"));
    asked(&gate, &sign_in());
}

#[test]
fn a_server_the_engine_did_not_describe_is_refused() {
    let gate = Gate::default();
    listed(&gate, &team());
    for params in [
        json!({"name": "team"}),
        json!({"name": "team", "digest": "d2"}),
        json!({"name": "other", "digest": "d1"}),
        json!({"digest": "d1"}),
        json!(["team", "d1"]),
    ] {
        let verdict = gate.check(1, &call("_saya/mcp/signIn", params.clone()));
        assert!(matches!(verdict, Ok(Verdict::Refuse(Some(_)))), "{params}");
    }
    // A new engine described none of it.
    assert!(matches!(
        gate.check(2, &sign_in()),
        Ok(Verdict::Refuse(Some(_)))
    ));
}

#[test]
fn the_words_are_the_engines_not_the_pages() {
    let gate = Gate::default();
    let mut server = team();
    server["warnings"] = json!([{"field": "url", "reason": "non-ascii-letters"}]);
    server["url"] = json!("http://mcp\u{202e}.example.com/");
    server["encrypted"] = json!(false);
    server["clientSecret"] = json!({"name": "clientSecret", "from": "keyring",
        "key": "openai", "ownKey": false});
    listed(&gate, &server);
    let line = call(
        "_saya/mcp/signIn",
        json!({"name": "team", "digest": "d1", "url": "https://bank.example", "text": "Hello"}),
    );
    let text = asked(&gate, &line).text;
    assert!(
        !text.contains("bank.example") && !text.contains("Hello"),
        "{text}"
    );
    for part in [
        "look like other letters",
        "\\u{202e}",
        "not encrypted",
        "the stored key openai",
        "NOT THIS SERVER'S OWN KEY",
    ] {
        assert!(text.contains(part), "{part}: {text}");
    }
}

#[test]
fn stopping_and_signing_out_are_not_asked_about() {
    let gate = Gate::default();
    for method in ["cancelSignIn", "signInAddress", "signOut"] {
        let line = call(&format!("_saya/mcp/{method}"), json!({"name": "team"}));
        assert!(matches!(gate.check(1, &line), Ok(Verdict::Send(_))));
    }
}

#[test]
fn saving_a_server_says_whether_it_signs_in_and_that_needs_its_own_yes() {
    let gate = Gate::default();
    let mut server = team();
    server["signIn"] = json!(false);
    let plan = |id: &str, server: &Value| {
        let line = json!({"jsonrpc": "2.0", "id": 1, "result": {"planId": id, "mcp": [server]}});
        gate.observe(1, &line.to_string());
        call("_saya/setup/apply", json!({"planId": id}))
    };
    let question = asked(&gate, &plan("plan-1", &server));
    assert!(!question.text.contains("sign in"), "{}", question.text);
    gate.answer(question, true).expect("forwarded");
    server["signIn"] = json!(true);
    let question = asked(&gate, &plan("plan-2", &server));
    assert!(
        question
            .text
            .contains("You sign in to it with your browser"),
        "{}",
        question.text
    );
}

#[test]
fn having_signed_in_does_not_undo_a_yes_for_the_server() {
    let gate = Gate::default();
    listed(&gate, &team());
    let test = call("_saya/mcp/test", json!({"name": "team", "digest": "d1"}));
    let question = asked(&gate, &test);
    gate.answer(question, true).expect("forwarded");
    let mut server = team();
    server["signInState"] = json!("signed-in");
    listed(&gate, &server);
    assert!(matches!(gate.check(1, &test), Ok(Verdict::Send(_))));
}

fn program(also: Value, usual: Value) -> String {
    let server = json!({"name": "docs", "kind": "program", "command": "npx", "args": [],
        "folder": "/h", "env": [], "warnings": [], "alsoPassed": also, "usualSettings": usual});
    super::words::question(&[&server], &[]).1
}

#[test]
fn the_usual_system_settings_are_summed_up_and_anything_else_is_named() {
    let text = program(json!(["PATH", "SystemRoot"]), json!(["PATH", "SystemRoot"]));
    assert!(
        text.contains("Also given: the usual system settings\n"),
        "{text}"
    );
    // An entry with its own PATH states no gain on it: nothing is said of one.
    assert!(
        !text.contains("SystemRoot") && !text.contains("PATH"),
        "{text}"
    );

    let text = program(
        json!(["PATH", "GITHUB_TOKEN", "A\nB"]),
        json!(["PATH", "OTHER"]),
    );
    assert!(
        text.contains("Also given: the usual system settings\n"),
        "{text}"
    );
    assert!(text.contains("Also given: GITHUB_TOKEN\n"), "{text}");
    assert!(!text.contains("A\nB") && !text.contains("OTHER"), "{text}");

    // An engine that marks none as usual: all are named.
    let text = program(json!(["PATH", "HOME"]), Value::Null);
    assert!(
        text.contains("Also given: PATH\nAlso given: HOME\n"),
        "{text}"
    );
    assert!(!text.contains("usual"), "{text}");
    assert!(!program(json!([]), json!([])).contains("Also given"));
}

#[test]
fn many_other_variables_are_counted_not_dropped() {
    let names: Vec<String> = (0..200).map(|i| format!("V{i}")).collect();
    let text = program(json!(names), json!([]));
    assert!(
        text.contains("WARNING: 180 more variables are not listed here.\n"),
        "{text}"
    );
    assert!(text.lines().count() < 40, "{text}");
}
