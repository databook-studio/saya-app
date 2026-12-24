//! What the page may not do on its own: start a tool server, save one, or point web search
//! somewhere. Each needs a yes in a native dialog. What is allowed at all is the engine's to
//! judge; nothing here checks a name, a command, an address or a key.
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

/// What a plan would set for web search, from the engine's own list of changes (it states no
/// server for it). A removal starts and sends nothing.
fn search(changes: &Value) -> Option<Value> {
    let set: Vec<Value> = changes
        .as_array()?
        .iter()
        .filter(|c| {
            c["path"]
                .as_str()
                .is_some_and(|p| p.starts_with("web_search."))
                && !c["after"].is_null()
        })
        .map(|c| json!({"path": c["path"], "after": c["after"]}))
        .collect();
    (!set.is_empty()).then(|| json!({"kind": "search", "changes": set}))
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
        let mut planned = result["mcp"].as_array().cloned().unwrap_or_default();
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
            planned.extend(search(&result["changes"]));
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
            Some("_saya/websearch/test") if params["planId"].is_null() => {
                return Ok(Verdict::Send(canonical));
            }
            Some("_saya/setup/apply" | "_saya/websearch/test") => {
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
            .filter(|s| !seen.approved.contains(&what(s)))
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
