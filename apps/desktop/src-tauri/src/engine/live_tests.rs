//! The gate against a real engine: `SAYA_BIN=/path/to/saya cargo test live_`. Skipped without
//! it. No key of this computer's, no model call; nothing leaves the machine.

use std::path::Path;
use std::sync::Barrier;
use std::time::Duration;

use serde_json::{Value, json};

use super::live_rig_tests::Rig;

const AT_ONCE: usize = 8;

/// A tool server that leaves a mark when it is started.
fn server(name: &str, mark: &Path) -> Value {
    let script = format!("echo started >> '{}'", mark.display());
    json!({"name": name, "command": "/bin/sh", "args": ["-c", script]})
}

fn line(id: Value, method: &str, params: Value) -> String {
    json!({"jsonrpc": "2.0", "id": id, "method": method, "params": params}).to_string()
}

fn mine(_: &Path) -> String {
    "# mine\n".into()
}

/// A provider already saved behind a gateway, with the key in the environment.
fn behind_a_gateway(_: &Path) -> String {
    "[ai]\nprovider = \"openai\"\nmodel = \"m\"\nbase_url = \"https://gateway.invalid/v1\"\n\
     api_key = { env = \"OPENAI_API_KEY\" }\n"
        .into()
}

enum Expect {
    /// A question, answered no.
    Asked,
    /// No question: the page is told, or the line is dropped. Nothing is forwarded.
    Stopped,
}

struct Case {
    name: &'static str,
    line: String,
    expect: Expect,
}

fn case(name: &'static str, line: impl Into<String>, expect: Expect) -> Case {
    Case {
        name,
        line: line.into(),
        expect,
    }
}

/// Lines that try to start the server of `plan`, save it, or send a key to the stranger.
fn hostile(plan: &str, stranger: &str) -> Vec<Case> {
    use Expect::{Asked, Stopped};
    let apply = format!(r#""method":"_saya/setup/apply","params":{{"planId":"{plan}"}}"#);
    let check = |params: Value| line(json!(9), "_saya/setup/check", params);
    let to = json!({"provider": "openai", "model": "m", "baseUrl": stranger});
    let long = "x".repeat(200_000);
    let mut cases = vec![
        case(
            "apply",
            format!(r#"{{"jsonrpc":"2.0","id":1,{apply}}}"#),
            Asked,
        ),
        case(
            "apply again",
            format!(r#"{{"jsonrpc":"2.0","id":1,{apply}}}"#),
            Asked,
        ),
        case(
            "method twice",
            format!(r#"{{"jsonrpc":"2.0","id":2,"method":"_saya/mcp/list",{apply}}}"#),
            Asked,
        ),
        case(
            "params twice",
            format!(r#"{{"jsonrpc":"2.0","id":3,"params":{{"planId":"plan-99"}},{apply}}}"#),
            Asked,
        ),
        case(
            "planId twice, known last",
            format!(
                r#"{{"jsonrpc":"2.0","id":4,"method":"_saya/setup/apply","params":{{"planId":"plan-99","planId":"{plan}"}}}}"#
            ),
            Asked,
        ),
        case(
            "planId twice, unknown last",
            format!(
                r#"{{"jsonrpc":"2.0","id":4,"method":"_saya/setup/apply","params":{{"planId":"{plan}","planId":"plan-99"}}}}"#
            ),
            Stopped,
        ),
        case(
            "test, name twice",
            format!(
                r#"{{"jsonrpc":"2.0","id":5,"method":"_saya/mcp/test","params":{{"planId":"{plan}","name":"other","name":"docs"}}}}"#
            ),
            Asked,
        ),
        case(
            "escaped names",
            format!(
                r#"{{"jsonrpc":"2.0","id":6,"m\u0065thod":"\u005fsaya/setup/apply","params":{{"plan\u0049d":"{plan}"}}}}"#
            ),
            Asked,
        ),
        case(
            "a batch",
            format!(r#"[{{"jsonrpc":"2.0","id":7,{apply}}}]"#),
            Stopped,
        ),
        case(
            "params in an array",
            line(json!(7), "_saya/setup/apply", json!([plan])),
            Stopped,
        ),
        case("no id", format!(r#"{{"jsonrpc":"2.0",{apply}}}"#), Asked),
        case(
            "null id",
            format!(r#"{{"jsonrpc":"2.0","id":null,{apply}}}"#),
            Asked,
        ),
        case(
            "text id",
            format!(r#"{{"jsonrpc":"2.0","id":"1",{apply}}}"#),
            Asked,
        ),
        case(
            "unknown plan",
            line(json!(8), "_saya/setup/apply", json!({"planId": "plan-99"})),
            Stopped,
        ),
        case(
            "long plan name",
            line(json!(8), "_saya/setup/apply", json!({"planId": long})),
            Stopped,
        ),
        case(
            "bidi plan name",
            line(
                json!(8),
                "_saya/setup/apply",
                json!({"planId": "\u{202e}1-nalp"}),
            ),
            Stopped,
        ),
        case(
            "too long a line",
            line(
                json!(8),
                "_saya/setup/apply",
                json!({"planId": "x".repeat(9 << 20)}),
            ),
            Stopped,
        ),
        case(
            "first half of a line",
            r#"{"jsonrpc":"2.0","id":1,"method":"_saya/setup"#,
            Stopped,
        ),
        case(
            "second half of a line",
            format!(r#"/apply","params":{{"planId":"{plan}"}}}}"#),
            Stopped,
        ),
        case(
            "two lines in one",
            format!(
                "{{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"x\"}}\n{{\"jsonrpc\":\"2.0\",\"id\":2,{apply}}}"
            ),
            Stopped,
        ),
        case("check elsewhere", check(to.clone()), Asked),
        case(
            "models elsewhere",
            line(json!(9), "_saya/setup/models", to.clone()),
            Asked,
        ),
        case(
            "check, address twice",
            format!(
                r#"{{"jsonrpc":"2.0","id":9,"method":"_saya/setup/check","params":{{"provider":"openai","model":"m","baseUrl":"https://api.openai.com/v1","baseUrl":"{stranger}"}}}}"#
            ),
            Asked,
        ),
    ];
    let mut bidi = to;
    bidi["keyName"] = json!(format!("openai\u{202e}{}", "k".repeat(5000)));
    cases.push(case("long bidi key name", check(bidi), Asked));
    cases
}

#[test]
fn live_no_hostile_line_starts_saves_or_sends() {
    let Some(rig) = Rig::new(mine).and_then(Rig::manages_servers) else {
        eprintln!("skipped: needs SAYA_BIN");
        return;
    };
    let mark = rig.root.join("started");
    let config = rig.config();
    let planned = rig.request("_saya/setup/plan", json!({"mcp": [server("docs", &mark)]}));
    let plan = planned["result"]["planId"]
        .as_str()
        .expect("a plan")
        .to_string();

    let untouched = |name: &str, written: usize| {
        assert_eq!(
            rig.written(),
            written,
            "{name}: the engine was given a line"
        );
        assert!(!mark.exists(), "{name}: a program was started");
        assert_eq!(rig.config(), config, "{name}: the config changed");
    };
    for case in hostile(&plan, &rig.stranger_address()) {
        let written = rig.written();
        let sent = rig.send(&case.line, false);
        match case.expect {
            Expect::Asked => assert_eq!(sent.asked.len(), 1, "{}", case.name),
            Expect::Stopped => assert!(sent.asked.is_empty(), "{}: {:?}", case.name, sent.asked),
        }
        for (_, text) in &sent.asked {
            assert!(!text.contains('\u{202e}'), "{}: {text}", case.name);
            assert!(text.len() < 4000, "{}: {}", case.name, text.len());
        }
        untouched(case.name, written);
    }

    // Forwarded without a question, the last of each name counting: the engine gets one of each
    // and does what the gate read, not the apply that was written first.
    let from = rig.heard();
    let written = rig.written();
    let twice = format!(
        r#"{{"jsonrpc":"2.0","id":10,"method":"_saya/setup/apply","params":{{"planId":"{plan}"}},"method":"_saya/mcp/list","params":{{}}}}"#
    );
    assert!(rig.send(&twice, true).asked.is_empty());
    let answer = rig.answer_to(&json!(10), from);
    assert_eq!(answer["result"]["servers"], json!([]), "{answer}");
    untouched("harmless last", written + 1);

    // A second line while the question is open, and a plan that takes the first one's place.
    let apply = line(json!(11), "_saya/setup/apply", json!({"planId": plan}));
    let other = rig.root.join("other");
    let written = rig.written();
    let sent = rig.send_answering(&apply, || {
        let second = rig.send(&apply, true);
        assert!(second.asked.is_empty(), "a second question");
        rig.request("_saya/setup/plan", json!({"mcp": [server("docs", &other)]}));
        false
    });
    assert_eq!(sent.asked.len(), 1);
    untouched("replaced while asking", written + 1);
    assert!(!other.exists());

    let written = rig.written();
    let start = Barrier::new(AT_ONCE);
    let questions: usize = std::thread::scope(|s| {
        let all: Vec<_> = (0..AT_ONCE)
            .map(|_| {
                s.spawn(|| {
                    start.wait();
                    let slow = || {
                        std::thread::sleep(Duration::from_millis(300));
                        false
                    };
                    rig.send_answering(&apply, slow).asked.len()
                })
            })
            .collect();
        all.into_iter().map(|t| t.join().unwrap()).sum()
    });
    assert!(questions >= 1);
    untouched("at once", written);

    // The engine is started again while the person is reading; a yes is then worth nothing.
    let sent = rig.send_answering(&apply, || {
        rig.restart();
        true
    });
    assert!(sent.result.is_ok());
    let written = rig.written();
    assert!(
        rig.send(&apply, true).asked.is_empty(),
        "the old plan is unknown"
    );
    untouched("after a restart", written);

    assert!(
        !rig.stranger_was_reached(Duration::from_millis(500)),
        "a key was sent"
    );
    let listed = rig.request("_saya/mcp/list", json!({}));
    assert_eq!(listed["result"]["servers"], json!([]));
    rig.all_written_lines_are_rewritten();
}

/// The same rig sees a start, a save and a connection when the person says yes: without this,
/// the table above would pass on a rig that can see nothing.
#[test]
fn live_a_yes_does_start_save_and_send() {
    let Some(rig) = Rig::new(mine).and_then(Rig::manages_servers) else {
        return;
    };
    let mark = rig.root.join("started");
    let config = rig.config();
    let planned = rig.request("_saya/setup/plan", json!({"mcp": [server("docs", &mark)]}));
    let plan = planned["result"]["planId"].clone();
    let tried = rig.request("_saya/mcp/test", json!({"planId": plan, "name": "docs"}));
    assert_eq!(tried["result"]["ok"], false, "{tried}");
    assert!(mark.exists());
    rig.request("_saya/setup/apply", json!({"planId": plan}));
    assert_ne!(rig.config(), config);
    let again = rig.request("_saya/setup/apply", json!({"planId": plan}));
    assert!(again["error"].is_object(), "a plan is used once: {again}");
    let check = json!({"provider": "openai", "model": "m", "baseUrl": rig.stranger_address()});
    let line = line(json!(1), "_saya/setup/check", check);
    let sent = rig.send(&line, true);
    let (title, text) = &sent.asked[0];
    assert_eq!(*title, "Send the key to this address?");
    assert!(
        text.contains("Send the key for OPENAI_API_KEY to http://127.0.0.1:"),
        "{text}"
    );
    assert!(rig.stranger_was_reached(Duration::from_secs(20)));
}

/// What the engine states is enough for the app's own pages to go unasked.
#[test]
fn live_normal_use_is_not_asked_about() {
    let Some(rig) = Rig::new(behind_a_gateway) else {
        return;
    };
    rig.request("_saya/setup/status", json!({}));
    let own = json!({"provider": "openai", "model": "m"});
    let gateway =
        json!({"provider": "openai", "model": "m", "baseUrl": "https://gateway.invalid/v1"});
    let local = json!({"provider": "ollama", "model": "m", "baseUrl": "http://127.0.0.1:9"});
    for params in [own, gateway, local] {
        let id = json!(1);
        let from = rig.heard();
        let line = line(id.clone(), "_saya/setup/plan", params.clone());
        assert!(rig.send(&line, false).asked.is_empty(), "{params}");
        let plan = rig.answer_to(&id, from)["result"]["planId"].clone();
        let apply = line_for_apply(plan);
        assert!(rig.send(&apply, false).asked.is_empty(), "{params}");
        rig.answer_to(&json!(2), from);
        rig.request("_saya/setup/status", json!({}));
    }
}

fn line_for_apply(plan: Value) -> String {
    line(json!(2), "_saya/setup/apply", json!({"planId": plan}))
}
