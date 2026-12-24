//! What the page may not do on its own: start a program, send data to a server, or hand a server
//! a key that is not its own. Each needs a yes in a native dialog.
//!
//! The page only ever names a plan or a saved server. What it names is described by the engine,
//! whose answers pass through here first, so the question is built from the engine's words and
//! the page cannot describe what it is asking for. Every line is forwarded as it was read here
//! (parsed, then written out again), so the engine cannot read it differently.

mod words;

#[cfg(test)]
#[path = "tests.rs"]
mod tests;

use std::collections::VecDeque;
use std::sync::Mutex;

use serde_json::{Value, json};

use crate::error::AppError;

/// The search key's one name; the page may not point the search service at another key.
const SEARCH_KEY: &str = "web_search.brave";
/// Plans and saved servers remembered; the engine keeps fewer plans than this.
const MAX_PLANS: usize = 32;
const MAX_SERVERS: usize = 256;

#[derive(Default)]
struct Seen {
    generation: u64,
    plans: VecDeque<(String, Vec<Value>)>,
    servers: VecDeque<Value>,
    approved: Vec<String>,
    asking: bool,
}

impl Seen {
    /// An engine that was started again knows nothing its predecessor said.
    fn of(&mut self, generation: u64) {
        if self.generation != generation {
            *self = Seen {
                generation,
                asking: self.asking,
                ..Seen::default()
            };
        }
    }
}

#[derive(Default)]
pub struct Gate(Mutex<Seen>);

/// A line that waits for the person's answer.
#[derive(Debug)]
pub struct Question {
    pub title: &'static str,
    pub text: String,
    line: String,
    id: Value,
    generation: u64,
    wanted: Vec<String>,
}

#[derive(Debug)]
pub enum Verdict {
    /// Forward this to the engine.
    Send(String),
    /// Answer the page with this and forward nothing.
    Refuse(Option<String>),
    Ask(Box<Question>),
}

fn refusal(id: Option<&Value>, message: &str) -> Option<String> {
    let id = id.filter(|id| !id.is_null())?;
    Some(
        json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32002, "message": message}})
            .to_string(),
    )
}

/// What about a server needs a yes: every program, every address off this computer, and any key
/// that is not the server's own. Anything not understood needs one too.
fn needs_consent(server: &Value) -> bool {
    let borrowed = |list: &str| {
        server[list]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|row| row["ownKey"] != true))
    };
    server["kind"] != "web"
        || server["reach"] != "this-computer"
        || borrowed("headers")
        || borrowed("env")
}

/// The parts of a statement a yes is for. Whether a key is found today changes nothing.
fn what(server: &Value) -> String {
    let mut server = server.clone();
    if let Some(object) = server.as_object_mut() {
        for key in ["layer", "editable", "used", "sameNameAsUsed", "digest"] {
            object.remove(key);
        }
        for list in ["env", "headers"] {
            if let Some(rows) = object.get_mut(list).and_then(Value::as_array_mut) {
                for row in rows.iter_mut().filter_map(Value::as_object_mut) {
                    row.remove("resolves");
                }
            }
        }
    }
    server.to_string()
}

/// The search service may only be given its own key, and a key only at its own address.
fn search_allowed(change: &Value) -> bool {
    let Some(change) = change.as_object() else {
        return change.is_null();
    };
    let own_key = change
        .get("keyName")
        .is_none_or(|name| name.is_null() || name == SEARCH_KEY);
    let brave_elsewhere = change.get("endpoint").is_some_and(|v| !v.is_null())
        && change.get("provider").is_none_or(|p| p != "searxng");
    own_key && !brave_elsewhere
}

impl Gate {
    fn lock(&self) -> std::sync::MutexGuard<'_, Seen> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Notes what the engine said about plans and saved servers.
    pub fn observe(&self, generation: u64, line: &str) {
        if !line.contains("\"planId\"") && !line.contains("\"digest\"") {
            return;
        }
        let Ok(message) = serde_json::from_str::<Value>(line) else {
            return;
        };
        if message.get("method").is_some() {
            return;
        }
        let result = &message["result"];
        let mut seen = self.lock();
        seen.of(generation);
        let planned = result["mcp"].as_array().cloned().unwrap_or_default();
        let listed = result["servers"].as_array().into_iter().flatten();
        for server in planned.iter().chain(listed) {
            if server["digest"].is_string() {
                seen.servers.push_back(server.clone());
            }
        }
        while seen.servers.len() > MAX_SERVERS {
            seen.servers.pop_front();
        }
        if let Some(plan) = result["planId"].as_str() {
            seen.plans.push_back((plan.to_string(), planned));
            if seen.plans.len() > MAX_PLANS {
                seen.plans.pop_front();
            }
        }
    }

    /// Decides what happens to a line the page wants to send.
    pub fn check(&self, generation: u64, line: &str) -> Result<Verdict, AppError> {
        super::relay::frame_outgoing(line)?;
        let message: Value = serde_json::from_str(line)
            .ok()
            .filter(Value::is_object)
            .ok_or_else(|| AppError::InvalidLine("not one JSON message".into()))?;
        let canonical = message.to_string();
        let id = message.get("id");
        let params = &message["params"];
        let refuse = |why: &str| Ok(Verdict::Refuse(refusal(id, why)));
        let mut seen = self.lock();
        seen.of(generation);
        let asked: Vec<Value> = match message["method"].as_str() {
            Some("_saya/setup/plan") if !search_allowed(&params["webSearch"]) => {
                return refuse("The app does not send that key or address to a search service.");
            }
            Some("_saya/setup/apply") => {
                let plan = params["planId"].as_str();
                match seen
                    .plans
                    .iter()
                    .rev()
                    .find(|(p, _)| Some(p.as_str()) == plan)
                {
                    Some((_, servers)) => servers.clone(),
                    None => return refuse("The app did not see that plan. Plan again."),
                }
            }
            Some("_saya/mcp/test") => {
                let name = &params["name"];
                let found = match (params["planId"].as_str(), params["digest"].as_str()) {
                    (Some(plan), None) => seen
                        .plans
                        .iter()
                        .rev()
                        .find(|(p, _)| p == plan)
                        .and_then(|(_, servers)| servers.iter().find(|s| s["name"] == *name)),
                    (None, Some(digest)) => seen
                        .servers
                        .iter()
                        .rev()
                        .find(|s| s["digest"] == digest && s["name"] == *name),
                    _ => None,
                };
                match found {
                    Some(server) => vec![server.clone()],
                    None => return refuse("The app did not see that server. Try again."),
                }
            }
            _ => return Ok(Verdict::Send(canonical)),
        };
        let waiting: Vec<&Value> = asked
            .iter()
            .filter(|s| needs_consent(s) && !seen.approved.contains(&what(s)))
            .collect();
        if waiting.is_empty() {
            return Ok(Verdict::Send(canonical));
        }
        if seen.asking {
            return refuse("Answer the question the app is already asking first.");
        }
        let (title, text) = words::question(&waiting);
        let wanted = waiting.iter().map(|s| what(s)).collect();
        seen.asking = true;
        Ok(Verdict::Ask(Box::new(Question {
            title,
            text,
            line: canonical,
            id: id.cloned().unwrap_or(Value::Null),
            generation,
            wanted,
        })))
    }

    /// Takes the person's answer: the line to forward, or what to tell the page.
    pub fn answer(&self, question: Question, yes: bool) -> Result<String, Option<String>> {
        let mut seen = self.lock();
        seen.asking = false;
        if !yes {
            return Err(refusal(
                Some(&question.id),
                "You did not allow it, so nothing was started or saved.",
            ));
        }
        if seen.generation != question.generation {
            return Err(refusal(
                Some(&question.id),
                "The engine was restarted. Plan again.",
            ));
        }
        seen.approved.extend(question.wanted);
        Ok(question.line)
    }
}
