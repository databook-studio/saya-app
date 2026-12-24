//! Which hosts gh is asked about, and which of the user's tokens it takes there. `origin` is
//! the folder's own text: it must not be able to send a token, or a request, to a host the
//! user never chose.

use std::path::PathBuf;
use std::process::Command;

use super::gh::Gh;

const DOTCOM: &str = "github.com";
/// gh sends these to any host that is not github.com or ghe.com.
const ENTERPRISE_TOKENS: [&str; 2] = ["GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"];
/// And these to github.com and every ghe.com host.
const DOTCOM_TOKENS: [&str; 2] = ["GH_TOKEN", "GITHUB_TOKEN"];

fn set(name: &str) -> Option<PathBuf> {
    std::env::var_os(name)
        .filter(|v| !v.is_empty())
        .map(PathBuf::from)
}

/// The folder gh keeps its settings in, by gh's own rules.
pub(super) fn config_dir() -> Option<PathBuf> {
    set("GH_CONFIG_DIR")
        .or_else(|| set("XDG_CONFIG_HOME").map(|d| d.join("gh")))
        .or_else(|| {
            cfg!(windows)
                .then(|| set("APPDATA").map(|d| d.join("GitHub CLI")))
                .flatten()
        })
        .or_else(|| std::env::home_dir().map(|d| d.join(".config").join("gh")))
}

impl Gh {
    /// The host the user put in `GH_HOST`.
    fn is_users(&self, host: &str) -> bool {
        self.user_host
            .as_deref()
            .is_some_and(|own| own.eq_ignore_ascii_case(host))
    }

    /// Whether `host` is github.com, the user's own, or one gh is logged in to. Read from
    /// gh's file, so that asking contacts nothing; only the top-level names are looked at.
    pub(super) fn knows(&self, host: &str) -> bool {
        if host.eq_ignore_ascii_case(DOTCOM) || self.is_users(host) {
            return true;
        }
        let hosts = self
            .config_dir
            .as_deref()
            .and_then(|dir| std::fs::read_to_string(dir.join("hosts.yml")).ok())
            .unwrap_or_default();
        hosts
            .lines()
            .filter(|line| !line.starts_with([' ', '\t', '#']))
            .filter_map(|line| line.trim_end().strip_suffix(':'))
            .any(|name| name.trim_matches(['"', '\'']).eq_ignore_ascii_case(host))
    }

    /// Takes from gh's environment the tokens the user did not mean for `host`.
    pub(super) fn keep_tokens_home(&self, command: &mut Command, host: &str) {
        if self.is_users(host) {
            return;
        }
        for name in ENTERPRISE_TOKENS {
            command.env_remove(name);
        }
        if !host.eq_ignore_ascii_case(DOTCOM) {
            for name in DOTCOM_TOKENS {
                command.env_remove(name);
            }
        }
    }
}

#[cfg(all(test, unix))]
#[path = "gh_hosts_tests.rs"]
mod tests;
