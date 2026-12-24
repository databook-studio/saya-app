//! A saved key and a new address: when the question comes, and when it must not.

use serde_json::{Value, json};

use super::{Gate, Question, Verdict};

const GW: &str = "https://gateway.example/v1";

fn row(id: &str, needs: bool, var: Option<&str>, env: bool, own: Option<&str>) -> Value {
    let mut row = json!({"id": id, "needsBaseUrl": needs, "connection": {"envKey": env}});
    if let Some(var) = var {
        row["keyEnvVar"] = json!(var);
    }
    if let Some(own) = own {
        row["defaultBaseUrl"] = json!(own);
    }
    row
}

fn gate() -> Gate {
    let gate = Gate::default();
    let rows = [
        row("openai", false, Some("OPENAI_API_KEY"), false, None),
        row(
            "openrouter",
            false,
            Some("OPENROUTER_API_KEY"),
            true,
            Some("https://openrouter.ai/api/v1"),
        ),
        row(
            "openai-compatible",
            true,
            Some("OPENAI_API_KEY"),
            false,
            None,
        ),
        row("ollama", false, None, false, Some("http://localhost:11434")),
    ];
    hear(&gate, json!(90), json!({"providers": rows}));
    gate
}

fn hear(gate: &Gate, id: Value, result: Value) {
    gate.observe(
        1,
        &json!({"jsonrpc": "2.0", "id": id, "result": result}).to_string(),
    );
}

fn send(gate: &Gate, id: u64, method: &str, params: Value) -> Verdict {
    let line = json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params});
    gate.check(1, &line.to_string()).unwrap()
}

fn check(gate: &Gate, params: Value) -> Verdict {
    send(gate, 1, "_saya/setup/check", params)
}

fn asked(verdict: Verdict) -> Question {
    match verdict {
        Verdict::Ask(question) => *question,
        other => panic!("no question: {other:?}"),
    }
}

fn quiet(verdict: Verdict) {
    assert!(matches!(verdict, Verdict::Send(_)), "{verdict:?}");
}

fn with(provider: &str, key: Option<&str>, address: Option<&str>) -> Value {
    let mut params = json!({"provider": provider, "model": "m"});
    if let Some(key) = key {
        params["keyName"] = json!(key);
    }
    if let Some(address) = address {
        params["baseUrl"] = json!(address);
    }
    params
}

#[test]
fn a_saved_key_to_a_new_address_is_asked_once_for_the_pair() {
    let gate = gate();
    let question = asked(check(&gate, with("openai", Some("openai"), Some(GW))));
    assert!(
        question
            .text
            .contains("Send the key for openai to https://gateway.example?"),
        "{}",
        question.text
    );
    assert!(gate.answer(question, false).is_err());
    let again = asked(check(&gate, with("openai", Some("openai"), Some(GW))));
    gate.answer(again, true).unwrap();
    for method in ["_saya/setup/check", "_saya/setup/models"] {
        quiet(send(
            &gate,
            2,
            method,
            with("openai", Some("openai"), Some(GW)),
        ));
    }
    asked(check(
        &gate,
        with("openai", Some("openai"), Some("https://other.example")),
    ));
}

#[test]
fn models_asks_as_check_does() {
    let gate = gate();
    asked(send(
        &gate,
        1,
        "_saya/setup/models",
        with("openai", Some("openai"), Some(GW)),
    ));
}

#[test]
fn normal_use_sees_no_question() {
    let gate = gate();
    quiet(check(&gate, with("openai", Some("openai"), None)));
    quiet(check(
        &gate,
        with(
            "openrouter",
            Some("openrouter"),
            Some("https://openrouter.ai/api/v1"),
        ),
    ));
    quiet(check(
        &gate,
        with("ollama", None, Some("http://127.0.0.1:11434")),
    ));
    quiet(check(
        &gate,
        with("openai-compatible", None, Some("http://localhost:8000/v1")),
    ));
}

#[test]
fn the_environment_key_counts_as_a_saved_key() {
    let gate = gate();
    let question = asked(check(&gate, with("openrouter", None, Some(GW))));
    assert!(
        question.text.contains("OPENROUTER_API_KEY"),
        "{}",
        question.text
    );
    // An entry name that may not exist: the variable would be sent instead, and is named.
    gate.answer(question, false).unwrap_err();
    let question = asked(check(&gate, with("openrouter", Some("nothing"), Some(GW))));
    assert!(
        question.text.contains("OPENROUTER_API_KEY"),
        "{}",
        question.text
    );
}

#[test]
fn a_key_typed_in_the_window_goes_to_the_address_it_is_first_used_with() {
    let gate = gate();
    gate.typed("openai-compatible");
    quiet(check(
        &gate,
        with("openai-compatible", Some("openai-compatible"), Some(GW)),
    ));
    quiet(send(
        &gate,
        2,
        "_saya/setup/models",
        with("openai-compatible", Some("openai-compatible"), Some(GW)),
    ));
    asked(check(
        &gate,
        with(
            "openai-compatible",
            Some("openai-compatible"),
            Some("https://other.example"),
        ),
    ));
}

#[test]
fn a_typed_key_used_at_the_providers_own_address_is_bound_there() {
    let gate = gate();
    gate.typed("openai");
    quiet(check(&gate, with("openai", Some("openai"), None)));
    asked(check(&gate, with("openai", Some("openai"), Some(GW))));
}

#[test]
fn a_removed_key_is_no_longer_a_typed_one() {
    let gate = gate();
    gate.typed("openai");
    gate.forgot("openai");
    asked(check(&gate, with("openai", Some("openai"), Some(GW))));
}

#[test]
fn what_the_engine_says_is_saved_needs_no_question() {
    let gate = gate();
    hear(
        &gate,
        json!(91),
        json!({"configured": true, "endpointHost": "gateway.example",
        "keySource": "keyring", "keyName": "openai"}),
    );
    hear(
        &gate,
        json!(92),
        json!({"roles": {}, "profiles": [
        {"name": "p", "layer": "user", "baseUrl": "https://mine.example/v1", "keyName": "work"},
        {"name": "q", "layer": "project", "baseUrl": "https://repo.example/v1", "keyName": "work"}]}),
    );
    quiet(check(&gate, with("openai", Some("openai"), Some(GW))));
    quiet(check(
        &gate,
        with("openai", Some("work"), Some("https://mine.example/other")),
    ));
    asked(check(
        &gate,
        with("openai", Some("work"), Some("https://repo.example/v1")),
    ));
}

#[test]
fn a_saved_host_does_not_cover_plain_http() {
    let gate = gate();
    hear(
        &gate,
        json!(91),
        json!({"endpointHost": "gateway.example",
        "keySource": "keyring", "keyName": "openai"}),
    );
    asked(check(
        &gate,
        with("openai", Some("openai"), Some("http://gateway.example/v1")),
    ));
}

#[test]
fn saving_is_asked_at_apply_for_the_provider_and_for_each_profile() {
    let gate = gate();
    let plans = [
        with("openai", Some("openai"), Some(GW)),
        json!({"profiles": {"upsert": [{"name": "p", "provider": "openai", "model": "m",
            "baseUrl": GW, "keyName": "openai"}]}}),
        json!({"provider": "azure", "model": "m", "cloud":
            {"baseUrl": GW, "auth": "entra", "client_secret_env": "DB_PASSWORD"}}),
    ];
    for (n, params) in (0u64..).zip(plans) {
        quiet(send(&gate, 10 + n, "_saya/setup/plan", params));
        hear(
            &gate,
            json!(10 + n),
            json!({"planId": format!("plan-{n}"), "changes": []}),
        );
        let question = asked(send(
            &gate,
            20 + n,
            "_saya/setup/apply",
            json!({"planId": format!("plan-{n}")}),
        ));
        assert!(
            question.text.contains("gateway.example"),
            "{}",
            question.text
        );
        gate.answer(question, false).unwrap_err();
    }
}

#[test]
fn an_id_still_waiting_for_its_plan_cannot_be_used_again() {
    let gate = gate();
    quiet(send(
        &gate,
        7,
        "_saya/setup/plan",
        with("openai", Some("openai"), Some(GW)),
    ));
    for method in ["_saya/setup/plan", "_saya/mcp/list"] {
        assert!(matches!(
            send(&gate, 7, method, with("openai", None, None)),
            Verdict::Refuse(_)
        ));
    }
    hear(&gate, json!(7), json!({"planId": "plan-1", "changes": []}));
    quiet(send(&gate, 7, "_saya/mcp/list", json!({})));
    asked(send(
        &gate,
        8,
        "_saya/setup/apply",
        json!({"planId": "plan-1"}),
    ));
}

#[test]
fn the_yes_outlasts_a_restarted_engine() {
    let gate = gate();
    let question = asked(check(&gate, with("openai", Some("openai"), Some(GW))));
    gate.answer(question, true).unwrap();
    let line = json!({"jsonrpc": "2.0", "id": 1, "method": "_saya/setup/check",
        "params": with("openai", Some("openai"), Some(GW))});
    quiet(gate.check(2, &line.to_string()).unwrap());
}

#[test]
fn what_a_provider_is_outlasts_a_restarted_engine() {
    let gate = gate();
    let line = json!({"jsonrpc": "2.0", "id": 1, "method": "_saya/setup/check",
        "params": with("ollama", None, Some("http://127.0.0.1:11434"))});
    quiet(gate.check(2, &line.to_string()).unwrap());
}

#[test]
fn the_saved_address_in_full_is_matched_to_the_port_and_scheme() {
    let gate = gate();
    hear(
        &gate,
        json!(91),
        json!({"endpointHost": "gateway.example", "baseUrl": "http://gateway.example:4000/v1",
        "keySource": "keyring", "keyName": "openai"}),
    );
    let to = |address| check(&gate, with("openai", Some("openai"), Some(address)));
    quiet(to("http://gateway.example:4000/v1"));
    for other in [
        "http://gateway.example:4001/v1",
        "https://gateway.example/v1",
    ] {
        let question = asked(to(other));
        gate.answer(question, false).unwrap_err();
    }
}
