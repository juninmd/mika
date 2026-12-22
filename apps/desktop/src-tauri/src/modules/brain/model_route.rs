//! Qual provedor e modelo atende cada PAPEL: a conversa (`Chat`), as tarefas de fundo (`Background`:
//! resumo, reflexão, extração e consolidação de memória) e os subagentes (`Subagent`).
//!
//! Sem configuração de papel, todo mundo usa o modelo da conversa. Com ela, o trabalho de fundo vai
//! para um modelo menor e mais barato sem mexer na voz da Mika.

use crate::config::store::ConfigStore;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ModelRole {
    Chat,
    Background,
    Subagent,
}

impl ModelRole {
    /// Prefixo das chaves `llm.<prefixo>Provider` / `llm.<prefixo>Model`. A conversa não tem: é a base.
    fn config_prefix(self) -> Option<&'static str> {
        match self {
            Self::Chat => None,
            Self::Background => Some("background"),
            Self::Subagent => Some("subagent"),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ModelRoute {
    pub provider: String,
    /// `None`: o modelo que a aba LLM configura para esse provedor.
    pub model: Option<String>,
}

fn text(store: &ConfigStore, path: &str) -> Option<String> {
    store.get(path).and_then(|value| value.as_str().map(str::trim).map(str::to_string)).filter(|value| !value.is_empty())
}

fn known_provider(id: String) -> Option<String> {
    let known = matches!(id.as_str(), "google" | "openrouter" | "ollama") || crate::modules::llm::openai_shaped(&id).is_some();
    known.then_some(id)
}

/// Um papel sem provedor próprio herda o da conversa; só o modelo configurado troca o modelo dela.
pub fn resolve(store: &ConfigStore, role: ModelRole) -> ModelRoute {
    let chat_provider = super::llm_provider::resolve_provider_id(store);
    let Some(prefix) = role.config_prefix() else {
        return ModelRoute { provider: chat_provider, model: None };
    };
    let provider = text(store, &format!("llm.{prefix}Provider")).and_then(known_provider);
    let model = text(store, &format!("llm.{prefix}Model"));
    ModelRoute { provider: provider.unwrap_or(chat_provider), model }
}

/// Quem tenta o turno quando `failed` cai antes de qualquer efeito, em ordem: o reserva escolhido
/// (`llm.fallbackProvider`) e, por último, o Ollama local (02-providers.md: alvo final do failover).
pub fn fallbacks(store: &ConfigStore, failed: &str) -> Vec<String> {
    let mut chain: Vec<String> = text(store, "llm.fallbackProvider").and_then(known_provider).into_iter().collect();
    chain.push("ollama".to_string());
    chain.dedup();
    chain.retain(|provider| provider != failed);
    chain
}

/// `route`, or its first backup while the health latch holds that pair: work outside the conversation
/// runs after every reply, so without this each message sent several calls to a provider that refused.
/// Reads the latch without `is_blocked`, whose half-open attempt belongs to the chat turn.
pub fn around_outage(store: &ConfigStore, route: ModelRoute) -> ModelRoute {
    if route.provider == "ollama" {
        return route;
    }
    let model = route.model.clone().unwrap_or_else(|| super::llm_provider::resolve_remote_config(store, &route.provider).model);
    let down = crate::modules::llm::provider_health::get(&route.provider, &model).is_some_and(|entry| entry.is_disabled());
    let backup = fallbacks(store, &route.provider).into_iter().next().filter(|_| down);
    backup.map_or(route, |provider| ModelRoute { provider, model: None })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn store() -> (ConfigStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("mika-model-route-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        (ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap(), dir)
    }

    /// Instalação sem nada configurado: fundo e subagente seguem a conversa, sem modelo trocado.
    #[test]
    fn every_role_follows_the_chat_model_until_one_is_configured() {
        let (store, dir) = store();
        store.set("llm.provider", json!("google")).unwrap();
        for role in [ModelRole::Chat, ModelRole::Background, ModelRole::Subagent] {
            assert_eq!(resolve(&store, role), ModelRoute { provider: "google".into(), model: None }, "{role:?}");
        }
        let _ = std::fs::remove_dir_all(dir);
    }

    /// O papel de fundo troca provedor e modelo sem tocar na conversa; só o modelo mantém o provedor dela.
    #[test]
    fn a_configured_role_takes_its_own_provider_and_model_and_leaves_chat_alone() {
        let (store, dir) = store();
        store.set("llm.provider", json!("google")).unwrap();
        store.set("llm.backgroundProvider", json!("ollama")).unwrap();
        store.set("llm.backgroundModel", json!("qwen3.5:0.8b")).unwrap();
        store.set("llm.subagentModel", json!("gemini-3.5-flash-lite")).unwrap();

        assert_eq!(resolve(&store, ModelRole::Background), ModelRoute { provider: "ollama".into(), model: Some("qwen3.5:0.8b".into()) });
        assert_eq!(resolve(&store, ModelRole::Subagent), ModelRoute { provider: "google".into(), model: Some("gemini-3.5-flash-lite".into()) });
        assert_eq!(resolve(&store, ModelRole::Chat), ModelRoute { provider: "google".into(), model: None });
        let _ = std::fs::remove_dir_all(dir);
    }

    /// A cadeia nunca repete quem acabou de falhar e sempre termina no Ollama local.
    #[test]
    fn the_fallback_chain_puts_the_chosen_reserve_before_local_ollama_and_skips_the_failed_one() {
        let (store, dir) = store();
        assert_eq!(fallbacks(&store, "google"), ["ollama"]);
        store.set("llm.fallbackProvider", json!("openrouter")).unwrap();
        assert_eq!(fallbacks(&store, "google"), ["openrouter", "ollama"]);
        assert_eq!(fallbacks(&store, "openrouter"), ["ollama"]);
        store.set("llm.fallbackProvider", json!("ollama")).unwrap();
        assert_eq!(fallbacks(&store, "google"), ["ollama"]);
        let _ = std::fs::remove_dir_all(dir);
    }

    /// Memory, summary and suggestions run after every reply: with a refused key they must not keep
    /// knocking on that provider, and a new failure there must not be needed to find the backup.
    #[test]
    fn work_outside_the_chat_goes_to_the_backup_only_while_the_provider_is_latched() {
        use crate::modules::llm::provider_health;
        let (store, dir) = store();
        store.set("llm.provider", json!("google")).unwrap();
        store.set("llm.googleModel", json!("test-around-outage")).unwrap();
        let route = resolve(&store, ModelRole::Background);
        assert_eq!(around_outage(&store, route.clone()), route, "healthy provider keeps the work");

        provider_health::record_failure("google", "test-around-outage", "status 401 Unauthorized", Some(401));
        assert_eq!(around_outage(&store, route.clone()), ModelRoute { provider: "ollama".into(), model: None });

        provider_health::reset("google", "test-around-outage");
        assert_eq!(around_outage(&store, route.clone()), route);
        let _ = std::fs::remove_dir_all(dir);
    }
}
