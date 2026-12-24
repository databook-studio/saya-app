//! Which saved key a request would send to which address, and whether that pair is new.
//! "The provider's own address" and "already saved with that key" are the engine's statements
//! (`providers`, `status`, `profiles`); the app keeps no list of addresses.

use std::collections::{HashMap, HashSet};
use std::net::IpAddr;

use serde_json::Value;
use tauri::Url;

use crate::shown;

#[derive(Clone, Debug, PartialEq, Eq, Hash)]
pub(super) enum Key {
    /// An entry of the key store.
    Stored(String),
    /// An environment variable the engine reads a key from.
    Variable(String),
}

impl Key {
    fn name(&self) -> &str {
        match self {
            Key::Stored(name) | Key::Variable(name) => name,
        }
    }
}

/// An address reduced to what a key is sent to: scheme, host and port.
struct Origin {
    text: String,
    host: String,
    /// Encrypted, or never leaving this computer.
    safe: bool,
}

fn origin(address: &str) -> Origin {
    let parsed = Url::parse(address).ok().filter(Url::has_host);
    let Some(url) = parsed else {
        return Origin {
            text: address.to_string(),
            host: String::new(),
            safe: false,
        };
    };
    let host = url.host_str().unwrap_or_default().to_ascii_lowercase();
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    let local = bare == "localhost" || bare.parse::<IpAddr>().is_ok_and(|ip| ip.is_loopback());
    Origin {
        text: url.origin().ascii_serialization(),
        safe: url.scheme() == "https" || local,
        host,
    }
}

/// One provider setting a request names: where to, and with which key.
#[derive(Clone, Debug)]
pub(super) struct Use {
    provider: String,
    address: Option<String>,
    key_name: Option<String>,
    variables: Vec<String>,
}

fn draft(given: &Value) -> Option<Use> {
    let text = |value: &Value| value.as_str().map(ToOwned::to_owned);
    let cloud = &given["cloud"];
    Some(Use {
        provider: text(&given["provider"])?,
        address: text(&given["baseUrl"]).or_else(|| text(&cloud["baseUrl"])),
        key_name: text(&given["keyName"]),
        variables: ["credentials_env", "client_secret_env"]
            .iter()
            .filter_map(|field| text(&cloud[*field]))
            .collect(),
    })
}

/// What `params` of a setup request would use: the provider it names, and each profile.
pub(super) fn uses(params: &Value) -> Vec<Use> {
    let profiles = params["profiles"]["upsert"]
        .as_array()
        .into_iter()
        .flatten();
    std::iter::once(params)
        .chain(profiles)
        .filter_map(draft)
        .collect()
}

struct Provider {
    own: Option<String>,
    variable: Option<String>,
    variable_set: bool,
    needs_address: bool,
}

/// What the engine has stated about providers and saved addresses.
#[derive(Default)]
pub(super) struct Facts {
    providers: HashMap<String, Provider>,
    saved: HashSet<(Key, String)>,
    /// From the `status` of an engine that states a saved address as its host alone.
    hosts: HashSet<(Key, String)>,
}

impl Facts {
    pub(super) fn hear(&mut self, result: &Value) {
        for row in result["providers"].as_array().into_iter().flatten() {
            let Some(id) = row["id"].as_str() else {
                continue;
            };
            self.providers.insert(
                id.to_string(),
                Provider {
                    own: row["defaultBaseUrl"].as_str().map(|url| origin(url).text),
                    variable: row["keyEnvVar"].as_str().map(ToOwned::to_owned),
                    variable_set: row["connection"]["envKey"] == true,
                    needs_address: row["needsBaseUrl"] == true,
                },
            );
        }
        for row in result["profiles"].as_array().into_iter().flatten() {
            // A project's file is not the person having saved the pair.
            let Some(url) = row["baseUrl"].as_str().filter(|_| row["layer"] == "user") else {
                continue;
            };
            let stored = row["keyName"].as_str().map(|n| Key::Stored(n.into()));
            let variable = row["keyEnvVar"].as_str().map(|n| Key::Variable(n.into()));
            for key in stored.into_iter().chain(variable) {
                self.saved.insert((key, origin(url).text));
            }
        }
        // `status`: the key in use, and where. The full address when the engine states it,
        // else (an older engine) only its host name.
        if let Some(name) = result["keyName"].as_str() {
            let key = match result["keySource"].as_str() {
                Some("keyring") => Key::Stored(name.into()),
                Some("env") => Key::Variable(name.into()),
                _ => return,
            };
            if let Some(url) = result["baseUrl"].as_str() {
                self.saved.insert((key, origin(url).text));
            } else if let Some(host) = result["endpointHost"].as_str() {
                self.hosts.insert((key, host.to_ascii_lowercase()));
            }
        }
    }
}

/// A key and an address the person has not yet agreed to.
#[derive(Debug)]
pub(super) struct Pair {
    key: Key,
    to: String,
    /// Sent instead when no key is stored under the name.
    otherwise: Option<String>,
}

/// What lasts until the app closes, whatever the engine does.
#[derive(Default)]
pub(super) struct Kept {
    agreed: HashSet<(Key, String)>,
    /// Keys stored through this window, and the address each was first used with.
    typed: HashMap<String, Option<String>>,
}

impl Kept {
    pub(super) fn typed(&mut self, name: &str) {
        self.typed.insert(name.to_string(), None);
    }

    pub(super) fn forgot(&mut self, name: &str) {
        self.typed.remove(name);
    }

    pub(super) fn agree(&mut self, pairs: Vec<Pair>) {
        self.agreed
            .extend(pairs.into_iter().map(|pair| (pair.key, pair.to)));
    }

    /// Whether `key` was typed here and may go to `to`: the first address it meets is its own.
    fn just_typed(&mut self, key: &Key, to: &str) -> bool {
        let Key::Stored(name) = key else {
            return false;
        };
        match self.typed.get_mut(name) {
            Some(bound) => bound.get_or_insert_with(|| to.to_string()) == to,
            None => false,
        }
    }

    /// The pairs `uses` would need a yes for.
    pub(super) fn new_pairs(&mut self, facts: &Facts, uses: &[Use]) -> Vec<Pair> {
        let mut pairs = Vec::new();
        for one in uses {
            let row = facts.providers.get(&one.provider);
            let variable = row.and_then(|r| r.variable.clone().filter(|_| r.variable_set));
            let own = row.and_then(|r| r.own.clone());
            let to = one.address.as_deref().map(origin);
            let elsewhere = to.filter(|to| own.as_deref() != Some(&to.text));
            let Some(to) = elsewhere else {
                // Sent to the provider's own address: that is where a new key belongs.
                if let Some(name) = &one.key_name
                    && row.is_some_and(|r| !r.needs_address)
                {
                    self.just_typed(&Key::Stored(name.clone()), own.as_deref().unwrap_or(""));
                }
                continue;
            };
            let mut keys: Vec<(Key, Option<String>)> = Vec::new();
            match &one.key_name {
                Some(name) => keys.push((Key::Stored(name.clone()), variable)),
                None if row.is_none() => keys.push((Key::Variable(one.provider.clone()), None)),
                None => keys.extend(variable.map(|name| (Key::Variable(name), None))),
            }
            keys.extend(
                one.variables
                    .iter()
                    .map(|n| (Key::Variable(n.clone()), None)),
            );
            for (key, otherwise) in keys {
                let known = self.just_typed(&key, &to.text)
                    || self.agreed.contains(&(key.clone(), to.text.clone()))
                    || facts.saved.contains(&(key.clone(), to.text.clone()))
                    || (to.safe && facts.hosts.contains(&(key.clone(), to.host.clone())));
                if !known {
                    pairs.push(Pair {
                        key,
                        to: to.text.clone(),
                        otherwise,
                    });
                }
            }
        }
        pairs
    }
}

/// The dialog's words for `pairs`.
pub(super) fn words(pairs: &[&Pair]) -> String {
    let mut body = String::new();
    for pair in pairs {
        let to = shown::address(&pair.to, 160);
        body.push_str(&format!(
            "Send the key for {} to {to}?\n",
            shown::text(pair.key.name(), 80)
        ));
        if let Some(variable) = &pair.otherwise {
            body.push_str(&format!(
                "If nothing is stored under that name, {} is sent.\n",
                shown::text(variable, 80)
            ));
        }
    }
    body
}
