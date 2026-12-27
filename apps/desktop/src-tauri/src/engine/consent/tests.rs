use serde_json::{Value, json};

use super::*;

fn program() -> Value {
    json!({"name": "docs", "kind": "program", "command": "npx", "args": ["-y", "docs"],
        "folder": "/home/me", "env": [], "warnings": [], "digest": "d1"})
}

fn web(reach: &str, own: bool) -> Value {
    json!({"name": "team", "kind": "web", "url": "https://mcp.example.com/mcp", "reach": reach,
        "encrypted": true, "headers": [{"name": "Authorization", "from": "keyring",
        "key": "mcp.team.auth", "ownKey": own}], "warnings": [], "digest": "d2"})
}

fn planned(gate: &Gate, plan: &str, servers: Value) {
    let line = json!({"jsonrpc": "2.0", "id": 1, "result": {"planId": plan, "mcp": servers}});
    gate.observe(1, &line.to_string());
}

fn apply(plan: &str) -> String {
    json!({"jsonrpc": "2.0", "id": 7, "method": "_saya/setup/apply", "params": {"planId": plan}})
        .to_string()
}

fn call(method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": 8, "method": method, "params": params}).to_string()
}

fn verdict(gate: &Gate, line: &str) -> Verdict {
    gate.check(1, line).expect("a message")
}

fn asked(gate: &Gate, line: &str) -> Question {
    match verdict(gate, line) {
        Verdict::Ask(question) => *question,
        other => panic!("not asked: {other:?}"),
    }
}

fn refused(gate: &Gate, line: &str) -> String {
    match verdict(gate, line) {
        Verdict::Refuse(Some(answer)) => answer,
        other => panic!("not refused: {other:?}"),
    }
}

fn sent(gate: &Gate, line: &str) -> String {
    match verdict(gate, line) {
        Verdict::Send(line) => line,
        other => panic!("not sent: {other:?}"),
    }
}

#[test]
fn saving_or_testing_a_program_waits_for_a_yes() {
    let gate = Gate::default();
    planned(&gate, "plan-1", json!([program()]));
    let question = asked(&gate, &apply("plan-1"));
    assert_eq!(question.title, "Allow SAYA to run this program?");
    for part in [
        "docs",
        "Program: npx",
        "Argument 2: docs",
        "/home/me",
        "with your rights",
    ] {
        assert!(question.text.contains(part), "{part}: {}", question.text);
    }
    let line = gate.answer(question, true).expect("forwarded");
    assert!(
        line.contains("_saya/setup/apply") && line.contains("plan-1"),
        "{line}"
    );
}

#[test]
fn a_no_forwards_nothing_and_tells_the_page() {
    let gate = Gate::default();
    planned(&gate, "plan-1", json!([program()]));
    let test = call(
        "_saya/mcp/test",
        json!({"planId": "plan-1", "name": "docs"}),
    );
    let question = asked(&gate, &test);
    let answer = gate
        .answer(question, false)
        .expect_err("refused")
        .expect("an answer");
    assert!(
        answer.contains("\"id\":8") && answer.contains("did not allow"),
        "{answer}"
    );
    asked(&gate, &test);
}

#[test]
fn one_yes_covers_testing_and_saving_the_same_server_and_nothing_else() {
    let gate = Gate::default();
    planned(&gate, "plan-1", json!([program()]));
    let question = asked(
        &gate,
        &call(
            "_saya/mcp/test",
            json!({"planId": "plan-1", "name": "docs"}),
        ),
    );
    gate.answer(question, true).expect("forwarded");
    planned(&gate, "plan-2", json!([program()]));
    sent(&gate, &apply("plan-2"));
    let mut changed = program();
    changed["args"] = json!(["-y", "other"]);
    planned(&gate, "plan-3", json!([changed]));
    asked(&gate, &apply("plan-3"));
}

#[test]
fn a_plan_or_server_the_app_never_saw_is_refused() {
    let gate = Gate::default();
    refused(&gate, &apply("plan-1"));
    refused(
        &gate,
        &call("_saya/mcp/test", json!({"name": "docs", "digest": "d1"})),
    );
    planned(&gate, "plan-1", json!([program()]));
    refused(
        &gate,
        &call(
            "_saya/mcp/test",
            json!({"planId": "plan-1", "name": "other"}),
        ),
    );
    refused(
        &gate,
        &call(
            "_saya/mcp/test",
            json!({"planId": "plan-1", "digest": "d1", "name": "docs"}),
        ),
    );
    refused(&gate, &call("_saya/setup/apply", json!(["plan-1"])));
    // A new engine knows none of it.
    assert!(matches!(
        gate.check(2, &apply("plan-1")),
        Ok(Verdict::Refuse(_))
    ));
}

#[test]
fn a_saved_server_is_described_by_what_the_engine_listed() {
    let gate = Gate::default();
    let list = json!({"jsonrpc": "2.0", "id": 1, "result": {"servers": [program()]}});
    gate.observe(1, &list.to_string());
    asked(
        &gate,
        &call("_saya/mcp/test", json!({"name": "docs", "digest": "d1"})),
    );
}

#[test]
fn every_server_the_engine_states_needs_a_yes() {
    // The app judges none of it: not where it is, nor whose its keys are.
    for server in [
        web("this-computer", true),
        web("internet", false),
        json!({"name": "x", "kind": "new-kind", "digest": "d"}),
    ] {
        let gate = Gate::default();
        planned(&gate, "plan-1", json!([server]));
        asked(&gate, &apply("plan-1"));
    }
}

#[test]
fn a_borrowed_key_and_a_warning_are_said() {
    let gate = Gate::default();
    let mut server = web("internet", false);
    server["warnings"] = json!([{"field": "url", "reason": "non-ascii-letters"}]);
    planned(&gate, "plan-1", json!([server]));
    let question = asked(&gate, &apply("plan-1"));
    assert_eq!(question.title, "Allow SAYA to use this server?");
    assert!(
        question.text.contains("NOT THIS SERVER'S OWN KEY"),
        "{}",
        question.text
    );
    assert!(
        question.text.contains("look like other letters"),
        "{}",
        question.text
    );
    assert!(
        question.text.contains("can go to this address"),
        "{}",
        question.text
    );
}

#[test]
fn many_arguments_are_counted_not_dropped_and_hidden_characters_are_written() {
    let gate = Gate::default();
    let mut server = program();
    server["args"] = json!(vec!["a\u{202e}b"; 25]);
    planned(&gate, "plan-1", json!([server]));
    let text = asked(&gate, &apply("plan-1")).text;
    assert!(text.contains("5 more arguments are not listed"), "{text}");
    assert!(
        text.contains("a\\u{202e}b") && !text.contains('\u{202e}'),
        "{text}"
    );
}

#[test]
fn only_one_question_is_up_at_a_time() {
    let gate = Gate::default();
    planned(&gate, "plan-1", json!([program()]));
    let first = asked(&gate, &apply("plan-1"));
    refused(&gate, &apply("plan-1"));
    gate.answer(first, false).expect_err("no");
    asked(&gate, &apply("plan-1"));
}

#[test]
fn a_plan_that_sets_no_server_goes_straight_through() {
    let gate = Gate::default();
    gate.observe(
        1,
        r#"{"jsonrpc":"2.0","id":1,"result":{"planId":"plan-1","changes":[]}}"#,
    );
    sent(&gate, &apply("plan-1"));
}

#[test]
fn nothing_the_page_or_a_model_writes_counts_as_the_engine_saying_it() {
    let gate = Gate::default();
    let note = json!({"method": "session/update", "params": {"planId": "plan-9"},
        "result": {"planId": "plan-9"}});
    gate.observe(1, &note.to_string());
    refused(&gate, &apply("plan-9"));
}

#[test]
fn every_line_goes_on_as_it_was_read() {
    let gate = Gate::default();
    // Two names for one field: the engine is sent the one that was judged, once.
    let twice = r#"{"id":1,"method":"_saya/setup/apply","method":"session/list","params":{}}"#;
    assert_eq!(
        sent(&gate, twice),
        r#"{"id":1,"method":"session/list","params":{}}"#
    );
    for bad in ["[]", "[{\"method\":\"x\"}]", "not json", "1", ""] {
        assert!(gate.check(1, bad).is_err(), "{bad:?}");
    }
}

fn search_planned(gate: &Gate, plan: &str, changes: Value) {
    let line = json!({"jsonrpc": "2.0", "id": 1, "result": {"planId": plan, "changes": changes}});
    gate.observe(1, &line.to_string());
}

#[test]
fn saving_or_testing_a_search_service_asks_with_the_engines_own_changes() {
    let gate = Gate::default();
    let changes = json!([
        {"path": "web_search.endpoint", "after": "https://s.example/search"},
        {"path": "web_search.api_key", "after": "keyring:openai"},
    ]);
    search_planned(&gate, "plan-1", changes.clone());
    let test = call("_saya/websearch/test", json!({"planId": "plan-1"}));
    let question = asked(&gate, &test);
    assert_eq!(question.title, "Allow SAYA to use this search service?");
    for part in ["Address: https://s.example/search", "Key: keyring:openai"] {
        assert!(question.text.contains(part), "{part}: {}", question.text);
    }
    gate.answer(question, true).expect("forwarded");
    // The same changes planned again to save them are covered by that yes.
    search_planned(&gate, "plan-2", changes);
    sent(&gate, &apply("plan-2"));
    search_planned(
        &gate,
        "plan-3",
        json!([{"path": "web_search.endpoint", "after": "https://other.example"}]),
    );
    asked(&gate, &apply("plan-3"));
}

#[test]
fn a_search_plan_the_app_never_saw_is_refused_and_a_removal_starts_nothing() {
    let gate = Gate::default();
    refused(
        &gate,
        &call("_saya/websearch/test", json!({"planId": "plan-1"})),
    );
    // Testing what is already saved names no plan.
    sent(&gate, &call("_saya/websearch/test", json!({})));
    search_planned(
        &gate,
        "plan-1",
        json!([{"path": "web_search.provider", "before": "brave"}]),
    );
    sent(&gate, &apply("plan-1"));
}

#[test]
fn where_a_program_was_found_is_the_engines_to_say() {
    let mut server = program();
    server["command"] = json!("/usr/local/bin/docs");
    server.as_object_mut().unwrap().remove("foundAt");
    let (_, text) = super::words::question(&[&server], &[]);
    assert!(text.contains("Found at: used as written"), "{text}");
}

#[test]
fn a_reminder_is_answered_while_a_question_is_open_even_on_the_same_id() {
    let gate = Gate::default();
    planned(&gate, "plan-1", json!([program()]));
    let question = asked(&gate, &apply("plan-1"));
    // The engine asks the app, and its ids are its own: this one is the waiting apply's.
    let asks = json!({"jsonrpc": "2.0", "id": 7, "method": "_saya/reminder",
        "params": {"sessionId": "s", "action": "set", "inSeconds": 60, "text": "\"planId\""}});
    gate.observe(1, &asks.to_string());
    let answers = json!({"jsonrpc": "2.0", "id": 7, "result": {"cancelled": false}}).to_string();
    let sent: Value = serde_json::from_str(&sent(&gate, &answers)).unwrap();
    assert_eq!(sent, serde_json::from_str::<Value>(&answers).unwrap());
    assert!(gate.answer(question, true).is_ok());
}

#[test]
fn the_question_says_which_file_runs_and_what_is_put_on_the_path() {
    let gate = Gate::default();
    let mut server = program();
    server["foundAt"] = json!("/opt/tools/bin/npx");
    server["found"] = json!(true);
    server["pathAdds"] = json!("/opt/tools/bin");
    planned(&gate, "plan-1", json!([server]));
    let text = asked(&gate, &apply("plan-1")).text;
    for line in [
        "Found at: /opt/tools/bin/npx\n",
        "Also put first on PATH: /opt/tools/bin\n",
    ] {
        assert!(text.contains(line), "{line}: {text}");
    }
    let gone = Gate::default();
    let mut server = program();
    server["found"] = json!(false);
    planned(&gone, "plan-2", json!([server]));
    let text = asked(&gone, &apply("plan-2")).text;
    assert!(
        text.contains("Found at: not found on this computer\n"),
        "{text}"
    );
}
