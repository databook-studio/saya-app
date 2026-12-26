//! What the running engine has said, and what the page has asked it and not yet heard back.

use std::collections::VecDeque;

use serde_json::{Value, json};

use super::address::{Facts, Use};

/// Plans and saved servers remembered; the engine keeps fewer plans than this.
pub(super) const MAX_PLANS: usize = 32;
const MAX_SERVERS: usize = 256;

pub(super) struct Plan {
    pub id: String,
    pub servers: Vec<Value>,
    pub uses: Vec<Use>,
}

/// Where the engine found that a saved server signs people in.
pub(super) struct Found {
    id: String,
    name: Value,
    digest: Value,
    /// The engine's own lines about the hosts it goes to.
    pub says: Vec<String>,
}

#[derive(Default)]
pub(super) struct Seen {
    generation: u64,
    pub plans: VecDeque<Plan>,
    pub servers: VecDeque<Value>,
    found: VecDeque<Found>,
    pub approved: Vec<String>,
    /// Plan requests sent and not answered: the request id and what it would use.
    pub waiting: Vec<(Value, Vec<Use>)>,
    pub facts: Facts,
}

impl Seen {
    /// An engine that was started again knows none of its predecessor's plans or servers.
    /// What it said of providers and saved addresses still holds: the page may not ask again.
    pub fn of(&mut self, generation: u64) {
        if self.generation < generation {
            *self = Seen {
                generation,
                facts: std::mem::take(&mut self.facts),
                ..Seen::default()
            };
        }
    }

    pub fn generation(&self) -> u64 {
        self.generation
    }

    pub fn plan(&self, id: Option<&str>) -> Option<&Plan> {
        self.plans.iter().rev().find(|p| Some(p.id.as_str()) == id)
    }

    /// The server the engine last described under this name and digest.
    pub fn server(&self, params: &Value) -> Option<&Value> {
        let digest = params["digest"].as_str()?;
        let mut latest = self.servers.iter().rev();
        latest.find(|s| s["digest"] == digest && s["name"] == params["name"])
    }

    /// What the engine found under the id a sign-in names, for that same server.
    pub fn found(&self, params: &Value) -> Option<&Found> {
        let id = params["lookUpId"].as_str()?;
        let mut latest = self.found.iter().rev();
        latest.find(|f| f.id == id && f.name == params["name"] && f.digest == params["digest"])
    }

    fn hear_found(&mut self, result: &Value) {
        let (Some(id), Some(says)) = (result["lookUpId"].as_str(), result["says"].as_array())
        else {
            return;
        };
        let says: Vec<String> = says
            .iter()
            .filter_map(|line| line.as_str().map(str::to_string))
            .collect();
        if says.is_empty() {
            return;
        }
        self.found.push_back(Found {
            id: id.to_string(),
            name: result["name"].clone(),
            digest: result["digest"].clone(),
            says,
        });
        if self.found.len() > MAX_SERVERS {
            self.found.pop_front();
        }
    }

    /// Notes one line from the engine. A predecessor's late line is ignored.
    pub fn hear(&mut self, generation: u64, line: &str) {
        const MARKS: [&str; 7] = [
            "\"planId\"",
            "\"digest\"",
            "\"lookUpId\"",
            "\"providers\"",
            "\"profiles\"",
            "\"endpointHost\"",
            "\"error\"",
        ];
        if !MARKS.iter().any(|mark| line.contains(mark)) {
            return;
        }
        let Ok(message) = serde_json::from_str::<Value>(line) else {
            return;
        };
        self.of(generation);
        if message.get("method").is_some() || generation < self.generation {
            return;
        }
        let uses = match self.waiting.iter().position(|(id, _)| *id == message["id"]) {
            Some(at) => self.waiting.remove(at).1,
            None => Vec::new(),
        };
        let result = &message["result"];
        self.facts.hear(result);
        self.hear_found(result);
        let mut planned = result["mcp"].as_array().cloned().unwrap_or_default();
        let listed = result["servers"].as_array().into_iter().flatten();
        for server in planned.iter().chain(listed) {
            if server["digest"].is_string() {
                self.servers.push_back(server.clone());
            }
        }
        while self.servers.len() > MAX_SERVERS {
            self.servers.pop_front();
        }
        if let Some(id) = result["planId"].as_str() {
            planned.extend(search(&result["changes"]));
            self.plans.push_back(Plan {
                id: id.to_string(),
                servers: planned,
                uses,
            });
            if self.plans.len() > MAX_PLANS {
                self.plans.pop_front();
            }
        }
    }
}

/// The parts of a statement a yes is for. Whether a key is found today changes nothing.
pub(super) fn what(server: &Value) -> String {
    let mut server = server.clone();
    if let Some(object) = server.as_object_mut() {
        let standing = ["layer", "editable", "used", "sameNameAsUsed", "signInState"];
        for key in standing.into_iter().chain(["digest"]) {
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
