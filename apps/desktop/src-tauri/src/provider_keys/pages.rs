//! Where a person gets an API key: a fixed table from provider id to the provider's own
//! console page. The webview names only the id; the address is never taken from it.

/// The https console page for a provider id, or none for an id not in the table.
pub fn key_page(id: &str) -> Option<&'static str> {
    Some(match id {
        "openai" => "https://platform.openai.com/api-keys",
        "anthropic" => "https://console.anthropic.com/settings/keys",
        "gemini" => "https://aistudio.google.com/apikey",
        "openrouter" => "https://openrouter.ai/keys",
        "deepseek" => "https://platform.deepseek.com/api_keys",
        "groq" => "https://console.groq.com/keys",
        "mistral" => "https://console.mistral.ai/api-keys",
        "xai" => "https://console.x.ai",
        "together" => "https://api.together.xyz/settings/api-keys",
        "fireworks" => "https://fireworks.ai/account/api-keys",
        "cerebras" => "https://cloud.cerebras.ai",
        "zai" => "https://z.ai/manage-apikey/apikey-list",
        "moonshot" => "https://platform.moonshot.ai/console/api-keys",
        "huggingface" => "https://huggingface.co/settings/tokens",
        _ => return None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const KNOWN: [&str; 14] = [
        "openai",
        "anthropic",
        "gemini",
        "openrouter",
        "deepseek",
        "groq",
        "mistral",
        "xai",
        "together",
        "fireworks",
        "cerebras",
        "zai",
        "moonshot",
        "huggingface",
    ];

    #[test]
    fn every_known_provider_has_an_https_page() {
        for id in KNOWN {
            let url = key_page(id).unwrap_or_else(|| panic!("{id} has no page"));
            assert!(url.starts_with("https://"), "{id}: {url}");
            assert!(!url.contains(char::is_whitespace), "{id}: {url}");
        }
    }

    #[test]
    fn an_unknown_id_is_refused_and_nothing_is_built_from_it() {
        for id in [
            "",
            "OPENAI",
            "openai ",
            "evil",
            "https://evil.example",
            "../openai",
            "azure",
            "ollama",
        ] {
            assert_eq!(key_page(id), None, "{id:?}");
        }
    }

    #[test]
    fn the_pages_are_distinct() {
        let mut urls: Vec<_> = KNOWN.iter().filter_map(|id| key_page(id)).collect();
        urls.sort_unstable();
        urls.dedup();
        assert_eq!(urls.len(), KNOWN.len());
    }
}
