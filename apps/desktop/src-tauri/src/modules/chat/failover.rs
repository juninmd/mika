//! What the chat turn does when the configured provider is down and a backup answers: which pair sizes
//! the turn, and the warning that tells the user their provider (or their key) needs attention.

use super::send::health_key_for;
use super::turn_error::is_invalid_key;
use crate::config::store::ConfigStore;
use crate::modules::brain::model_route;
use crate::modules::llm::provider_health::HealthEntry;
use crate::modules::settings::tf;

/// The first backup of `provider`, or `None` when it has no backup: local Ollama is the end of the
/// chain (02-providers.md), so its own failure is final.
pub(super) fn first_backup(store: &ConfigStore, provider: &str) -> Option<(String, String)> {
    if provider == "ollama" {
        return None;
    }
    let next = model_route::fallbacks(store, provider).into_iter().next()?;
    Some(health_key_for(store, &next))
}

/// The localized warning for a reply served by a backup. `paid`: the backup was the remote reserve
/// (`llm.fallbackProvider`), not local Ollama.
pub(super) fn notice(store: &ConfigStore, provider: &str, failure: Option<&HealthEntry>, paid: bool, locale: &str) -> String {
    let refused = failure.is_some_and(|entry| is_invalid_key(entry.reason().unwrap_or_default()));
    let key = if refused { "chat.failover.invalidKey" } else { "chat.failover.unavailable" };
    let reserve = model_route::fallbacks(store, provider).into_iter().next().filter(|_| paid);
    let fallback = reserve.as_deref().map_or("Ollama (local)", display_name);
    tf(key, locale, &[("provider", display_name(provider)), ("fallback", fallback)])
}

fn display_name(provider: &str) -> &str {
    if let Some(external) = crate::modules::llm::external_provider::get(provider) {
        return external.label();
    }
    match provider {
        "google" => "Google Gemini",
        "openrouter" => "OpenRouter",
        "openaiCompatible" => "OpenAI-compatible",
        "unsloth" => "Unsloth",
        "ollama" => "Ollama",
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::modules::llm::provider_health;

    fn store() -> (ConfigStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("mika-chat-failover-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        (ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap(), dir)
    }

    /// The user must learn that THEIR KEY failed, and who answered instead: a silent switch hides the
    /// broken credential behind a reply that looks normal.
    #[test]
    fn a_refused_key_is_named_in_the_warning_along_with_who_answered() {
        let (store, dir) = store();
        let refused = provider_health::record_failure("google", "test-failover-notice", "ProviderResponseError: status 401 Unauthorized: bad", Some(401));
        let message = notice(&store, "google", Some(&refused), false, "pt-BR");
        assert_eq!(message, "A chave de API do Google Gemini foi recusada, então respondi com o Ollama (local). Corrija a chave em Configurações > LLM.");

        store.set("llm.fallbackProvider", json!("openrouter")).unwrap();
        let down = provider_health::record_failure("google", "test-failover-notice-2", "ProviderResponseError: status 503 Service Unavailable: x", Some(503));
        let message = notice(&store, "google", Some(&down), true, "pt-BR");
        assert!(message.contains("OpenRouter") && !message.contains("chave"), "{message}");
        provider_health::reset("google", "test-failover-notice");
        provider_health::reset("google", "test-failover-notice-2");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn local_ollama_has_no_backup_and_a_remote_provider_ends_on_it() {
        let (store, dir) = store();
        store.set("llm.fallbackProvider", json!("openrouter")).unwrap();
        assert_eq!(first_backup(&store, "ollama"), None);
        assert_eq!(first_backup(&store, "google").unwrap().0, "openrouter");
        assert_eq!(first_backup(&store, "openrouter").unwrap().0, "ollama");
        let _ = std::fs::remove_dir_all(dir);
    }
}
