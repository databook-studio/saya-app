//! What the page may not do on its own: start a tool server, save one, sign in to one, point web
//! search somewhere, or have a saved key sent to a new address. Each needs a yes in a native dialog.
//! What is allowed at all is the engine's to judge; nothing here checks a name, a command, an
//! address or a key.
//!
//! The page only ever names a plan or a saved server. What it names is described by the engine,
//! whose answers pass through here first, so the question is built from the engine's words and
//! the page cannot describe what it is asking for. Every line is forwarded as it was read here
//! (parsed, then written out again), so the engine cannot read it differently.

mod address;
mod seen;
mod words;

#[cfg(test)]
#[path = "address_tests.rs"]
mod address_tests;
#[cfg(test)]
#[path = "sign_in_tests.rs"]
mod sign_in_tests;
#[cfg(test)]
#[path = "tests.rs"]
mod tests;

use std::sync::Mutex;

use serde_json::{Value, json};

use address::{Kept, Pair};
use seen::{MAX_PLANS, Seen, what};

use crate::error::AppError;

#[derive(Default)]
struct State {
    seen: Seen,
    /// These two outlast the engine.
    kept: Kept,
    asking: bool,
}

#[derive(Default)]
pub struct Gate(Mutex<State>);

/// A line that waits for the person's answer.
#[derive(Debug)]
pub struct Question {
    pub title: &'static str,
    pub text: String,
    line: String,
    id: Value,
    generation: u64,
    wanted: Vec<String>,
    pairs: Vec<Pair>,
    refusal: &'static str,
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

impl Gate {
    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    /// Notes what the engine said about plans, saved servers and providers.
    pub fn observe(&self, generation: u64, line: &str) {
        self.lock().seen.hear(generation, line);
    }

    /// A key was stored through this window: its first address is where it was meant for.
    pub fn typed(&self, name: &str) {
        self.lock().kept.typed(name);
    }

    pub fn forgot(&self, name: &str) {
        self.lock().kept.forgot(name);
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
        let mut state = self.lock();
        let State { seen, kept, asking } = &mut *state;
        seen.of(generation);
        let method = message["method"].as_str();
        // An answer is matched to its request by id, so an id in use stays the plan's.
        if method.is_some() && seen.waiting.iter().any(|(w, _)| Some(w) == id) {
            return refuse("That request id is still in use.");
        }
        let mut servers = Vec::new();
        let mut uses = Vec::new();
        let mut signing = None;
        match method {
            Some("_saya/websearch/test") if params["planId"].is_null() => {}
            Some("_saya/setup/check" | "_saya/setup/models") => uses = address::uses(params),
            Some("_saya/setup/plan") => {
                let Some(id) = id.filter(|id| id.is_string() || id.is_number()) else {
                    return refuse("A plan needs a request id.");
                };
                if seen.waiting.len() >= MAX_PLANS {
                    return refuse("Too many plans are waiting. Restart the engine.");
                }
                seen.waiting.push((id.clone(), address::uses(params)));
            }
            Some(method @ ("_saya/setup/apply" | "_saya/websearch/test")) => {
                let Some(plan) = seen.plan(params["planId"].as_str()) else {
                    return refuse("The app did not see that plan. Plan again.");
                };
                servers = plan.servers.clone();
                // Testing the search service sends no provider key.
                if method == "_saya/setup/apply" {
                    uses = plan.uses.clone();
                }
            }
            Some("_saya/mcp/test") => {
                let name = &params["name"];
                let found = match (params["planId"].as_str(), params["digest"].as_str()) {
                    (Some(plan), None) => seen
                        .plan(Some(plan))
                        .and_then(|p| p.servers.iter().find(|s| s["name"] == *name)),
                    (None, Some(_)) => seen.server(params),
                    _ => None,
                };
                match found {
                    Some(server) => servers = vec![server.clone()],
                    None => return refuse("The app did not see that server. Try again."),
                }
            }
            // The engine looked first and keeps what it found under the id: the yes is for
            // that and nothing else.
            Some("_saya/mcp/signIn") => match (seen.server(params), seen.found(params)) {
                (Some(server), Some(found)) => signing = Some((server, found)),
                _ => return refuse("The app did not see where that server signs in. Try again."),
            },
            // Looking up asks a server the person saved, and the one it names, where to sign
            // in. It opens, registers and stores nothing.
            // Stopping a sign-in or signing out sends nothing and starts nothing.
            // `_saya/mcp/setEnabled` is not asked about: it switches one server of an open
            // session off and on again. The session holds only the servers already saved by
            // the person, each agreed to when it was saved, so it cannot start a new one (a
            // project file's server is not among them; `live_mcp_tests` checks both).
            _ => {}
        }
        let waiting: Vec<&Value> = servers
            .iter()
            .filter(|s| !seen.approved.contains(&what(s)))
            .collect();
        let pairs = kept.new_pairs(&seen.facts, &uses);
        // A sign-in is asked about each time: the page could open the browser over and over.
        if waiting.is_empty() && pairs.is_empty() && signing.is_none() {
            return Ok(Verdict::Send(canonical));
        }
        if *asking {
            return refuse("Answer the question the app is already asking first.");
        }
        let (title, text) = match &signing {
            Some((server, found)) => words::sign_in(server, &found.says),
            None => words::question(&waiting, &pairs.iter().collect::<Vec<_>>()),
        };
        let refusal = match &signing {
            Some(_) => "You did not allow it, so SAYA did not sign in.",
            None => "You did not allow it, so nothing was sent, started or saved.",
        };
        let wanted = waiting.iter().map(|s| what(s)).collect();
        *asking = true;
        Ok(Verdict::Ask(Box::new(Question {
            title,
            text,
            line: canonical,
            id: id.cloned().unwrap_or(Value::Null),
            generation,
            wanted,
            pairs,
            refusal,
        })))
    }

    /// Takes the person's answer: the line to forward, or what to tell the page.
    pub fn answer(&self, question: Question, yes: bool) -> Result<String, Option<String>> {
        let mut state = self.lock();
        state.asking = false;
        if !yes {
            return Err(refusal(Some(&question.id), question.refusal));
        }
        if state.seen.generation() != question.generation {
            return Err(refusal(
                Some(&question.id),
                "The engine was restarted. Plan again.",
            ));
        }
        state.seen.approved.extend(question.wanted);
        state.kept.agree(question.pairs);
        Ok(question.line)
    }
}
