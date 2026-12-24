//! Which pages the preview may show: plain `http` on this machine, nothing else. The webview
//! also checks before it asks, but this is the check that counts: every navigation, including
//! redirects and links inside the page, goes through `allowed`.

use tauri::Url;

use crate::error::AppError;

/// Longer than any dev-server address; a bound, not a target.
pub const MAX_URL_LEN: usize = 2048;

/// `localhost`, `*.localhost`, `127.0.0.1` and `[::1]`, on any port. The host is compared as the
/// URL parser normalised it, so `LOCALHOST` and `0x7f.1` are judged by what they really are.
fn is_local_host(host: &str) -> bool {
    host == "localhost"
        || host == "127.0.0.1"
        || host == "[::1]"
        || host
            .strip_suffix(".localhost")
            .is_some_and(|name| !name.is_empty() && !name.starts_with('.'))
}

/// The names the app's own pages and commands answer to on some systems. A preview of them
/// would be the app inside itself.
fn is_app_host(host: &str) -> bool {
    ["tauri.localhost", "ipc.localhost", "asset.localhost"]
        .iter()
        .any(|own| host == *own || host.strip_suffix(own).is_some_and(|sub| sub.ends_with('.')))
}

/// True for an `http` address on this machine without credentials.
pub fn allowed(url: &Url) -> bool {
    url.scheme() == "http"
        && url.username().is_empty()
        && url.password().is_none()
        && url
            .host_str()
            .is_some_and(|host| is_local_host(host) && !is_app_host(host))
}

/// Parses `raw` and refuses everything `allowed` refuses, with a message the user can read.
pub fn validate(raw: &str) -> Result<Url, AppError> {
    if raw.len() > MAX_URL_LEN {
        return Err(AppError::Denied("That address is too long.".into()));
    }
    let url = Url::parse(raw.trim())
        .map_err(|_| AppError::Denied("That is not a web address.".into()))?;
    if allowed(&url) {
        Ok(url)
    } else {
        Err(AppError::Denied(
            "The preview opens only http addresses on this computer (localhost, 127.0.0.1, [::1])."
                .into(),
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_local_dev_servers() {
        for ok in [
            "http://localhost",
            "http://localhost:3000/",
            "http://localhost:5173/app?x=1#top",
            "http://127.0.0.1:8080",
            "http://[::1]:9000/",
            "http://[0:0:0:0:0:0:0:1]:9000/",
            "http://app.localhost:3000",
            "http://a.b.localhost/",
            "HTTP://LOCALHOST:3000/",
            "http://LocalHost:3000/Path",
            "http://0x7f.0.0.1:3000/",
            "http://127.1:3000/",
        ] {
            assert!(validate(ok).is_ok(), "{ok}");
        }
    }

    #[test]
    fn refuses_look_alike_hosts() {
        for bad in [
            "http://localhost.evil.com",
            "http://localhost.evil.com:3000/",
            "http://evil.com/localhost",
            "http://evil.com?u=http://localhost",
            "http://notlocalhost",
            "http://localhost.",
            "http://.localhost",
            "http://127.0.0.1.evil.com",
            "http://127.0.0.2:3000",
            "http://0.0.0.0:3000",
            "http://[::2]:3000",
            "http://[::ffff:8.8.8.8]/",
            "http://192.168.1.5:3000",
            "http://example.com",
        ] {
            assert!(validate(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn refuses_credentials_that_hide_the_real_host() {
        for bad in [
            "http://127.0.0.1@evil.com",
            "http://localhost@evil.com/",
            "http://localhost:3000@evil.com/",
            "http://user:pass@localhost:3000/",
            "http://user@localhost/",
            "http://localhost%2f@evil.com/",
        ] {
            assert!(validate(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn refuses_the_apps_own_hosts() {
        for bad in [
            "http://tauri.localhost",
            "http://tauri.localhost/index.html",
            "http://ipc.localhost/engine_send",
            "http://IPC.localhost:80/",
            "http://asset.localhost/etc/passwd",
            "http://x.tauri.localhost/",
            "http://a.ipc.localhost:3000/",
        ] {
            assert!(validate(bad).is_err(), "{bad}");
        }
        assert!(validate("http://mytauri.localhost:3000").is_ok());
    }

    #[test]
    fn refuses_other_schemes() {
        for bad in [
            "https://localhost:3000",
            "https://127.0.0.1",
            "javascript:alert(1)",
            "JavaScript:alert(1)",
            "file:///etc/passwd",
            "file://localhost/etc/passwd",
            "data:text/html,<script>1</script>",
            "blob:http://localhost/x",
            "ftp://localhost",
            "ws://localhost:3000",
            "tauri://localhost",
            "ipc://localhost",
            "about:blank",
            "view-source:http://localhost",
        ] {
            assert!(validate(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn refuses_what_is_not_an_address_or_is_too_long() {
        for bad in [
            "",
            " ",
            "localhost:3000",
            "not a url",
            "//localhost",
            "/path",
        ] {
            assert!(validate(bad).is_err(), "{bad:?}");
        }
        let long = format!("http://localhost/{}", "a".repeat(MAX_URL_LEN));
        assert!(validate(&long).is_err());
    }

    #[test]
    fn the_message_never_repeats_the_address() {
        let message = validate("http://secret-host.example/?token=abc")
            .unwrap_err()
            .to_string();
        assert!(!message.contains("secret"), "{message}");
        assert!(!message.contains("token"), "{message}");
    }
}
