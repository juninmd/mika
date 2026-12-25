//! `mika:plugin-test` — porte parcial de `ipc/settings.ts` (rota `pluginTest`) +
//! `ipc/plugin-connection-test.ts::executePluginTest`. O botão "Validar" de cada aba de Settings.
//!
//! **Este arquivo NÃO reivindica o canal.** `modules/plugins/mod.rs` e `channel_gate.rs` já mediram
//! o porquê: `bridge.rs` roteia por CANAL INTEIRO (`state.native.owns(&channel)`), nunca por
//! `pluginId`/método — reivindicar hoje cortaria o sidecar fora da rota inteira e quebraria os 8
//! plugins tardios (`character`, `mcp`, `user`, `privacy`, `scheduler`, `person-catalog`, `mood`,
//! `gamer-companion`) que hoje respondem via `plugin.definition.testConnection` real. Só `desktop`
//! não declara — o denominador do ramo genérico é 8, não 9.
//!
//! O que este arquivo entrega, sem reivindicar nada: o registro `pluginId → TestConnection` (mesmo
//! formato de `modules/plugins/rpc.rs::RpcRegistry` — `OnceLock`, `register`; o numerador contra os
//! 8 é o número de entradas) e os TRÊS ramos que `executePluginTest` resolve embutidos, ANTES do ramo
//! genérico: `mika.voice` (voz), `llm`, `mika.embeddings`. Cada feature portada registra o próprio
//! teste aqui; quando o registro alcançar 8 entradas, o ramo genérico fecha e outra rodada
//! decide se reivindica o canal.
//!
//! ## Fidelidade medida, não assumida
//!
//! - **Fallback de `pluginId`** (`ipc/settings.ts`, rota `pluginTest`): `payload.pluginId ||
//!   payload.tabId`, e sem nenhum dos dois a rota devolve `{ ok: false, message: "Nenhum plugin
//!   especificado para teste." }` ANTES de chamar `executePluginTest` — reproduzido em [`dispatch`].
//! - **`mika.voice`**: voz e escuta, em `plugin_test_voice.rs`.
//! - **`llm`**: `testLlmConnection` (TS) resolve QUALQUER provider configurado, e **o Rust também
//!   resolve desde 2026-09-22** — `brain::turn::run_turn_llm_raw` cobre `ollama`, `google`,
//!   `openrouter`, `openaiCompatible` e `unsloth` (os dois últimos só em loopback, pela mesma guarda de SSRF
//!   fail-closed do catálogo). Chama a fachada de propósito, em vez de escolher o cliente aqui: a
//!   tela que TESTA a conexão tem de resolver o provedor pelo mesmo caminho da CONVERSA, senão ela
//!   dá verde num provedor que o chat não usa. Erro do provedor passa por [`mask_secret`] antes de
//!   sair, e a query de qualquer URL é cortada junto — a chave do Google vai por query string.
//! - **`mika.embeddings`**: os 5 provedores têm cliente real desde 2026-09-24
//!   (`memory::episodic::test_embedding`, reexportado pra fora do submódulo privado
//!   `memory::episodic::embedding` só para este chamador) — mesma tabela `resolve_embedding_target`
//!   que a produção (`generate_embedding`) usa, para a tela nunca dar verde num provider que a
//!   memória não usaria.
//!
//! Guarda de superfície: `assertOwnerSurface(context, 'pluginTest')` no TS libera só
//! `main`/`settings`/`wizard` — reuso de `super::handlers::assert_owner_surface`, já testado ali,
//! em vez de duplicar a regra.

use std::path::Path;
use std::sync::{Arc, OnceLock, RwLock};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::plugin_test_voice::test_voice_connection;
use super::test_redaction::mask_secret;
use crate::config::store::ConfigStore;
use crate::modules::brain::turn::{self, NullObserver, TurnAbortHandle};
use crate::protocol::InvokeContext;

const LLM_DEFAULT_PROMPT: &str = "Responda apenas com MIKA_OK para validar a conexao LLM.";

/// Contraparte de `PluginDefinition.testConnection` — cada feature tardia registra a própria
/// implementação aqui, com as dependências (config, etc.) já capturadas no construtor, mesmo padrão
/// de `ContentHandler` (`brain/tools/content.rs`) e de `RpcHandler` (`plugins/rpc.rs`).
#[async_trait]
pub trait TestConnection: Send + Sync {
    async fn call(&self, prompt: Option<&str>) -> Value;
}

#[derive(Default)]
pub struct TestRegistry {
    handlers: RwLock<std::collections::HashMap<String, Arc<dyn TestConnection>>>,
}

impl TestRegistry {
    pub fn register(&self, plugin_id: &str, handler: Arc<dyn TestConnection>) {
        let mut handlers = self.handlers.write().unwrap_or_else(|e| e.into_inner());
        if handlers.insert(plugin_id.to_string(), handler).is_some() {
            log::warn!("plugin test handler replaced: {plugin_id}");
        }
    }

    fn get(&self, plugin_id: &str) -> Option<Arc<dyn TestConnection>> {
        self.handlers.read().unwrap_or_else(|e| e.into_inner()).get(plugin_id).cloned()
    }
}

static REGISTRY: OnceLock<TestRegistry> = OnceLock::new();

pub fn registry() -> &'static TestRegistry {
    REGISTRY.get_or_init(TestRegistry::default)
}

/// Nothing broke: the user turned this off or never set it up. The UI shows it apart from a failure.
pub(crate) fn switched_off(message: &str) -> Value {
    json!({ "ok": false, "off": true, "message": message })
}

pub(super) fn named_ok(message: String) -> Value {
    json!({ "ok": true, "message": message })
}

pub(super) fn named_fail(message: String) -> Value {
    json!({ "ok": false, "message": message })
}

/// Espelha `path in combinedConfig ? combinedConfig[path] : store.get(path)` — transient config
/// (edição não salva na tela) vence, config persistida é o fallback.
pub(super) fn cfg_str(transient: &Value, store: &ConfigStore, path: &str) -> Option<String> {
    if let Some(value) = transient.get(path) {
        return value.as_str().map(str::to_string);
    }
    store.get(path).and_then(|v| v.as_str().map(str::to_string))
}

/// Par endereço↔credencial: a chave guardada só acompanha o endereço guardado. Endereço vindo da
/// tela leva, no máximo, a chave que veio junto com ele — nunca a do store.
fn endpoint_and_key(transient: &Value, store: &ConfigStore, url_path: &str, key_path: &str) -> (Option<String>, String) {
    if transient.get(url_path).is_some() {
        let key = transient.get(key_path).and_then(Value::as_str).unwrap_or_default();
        return (cfg_str(transient, store, url_path), key.to_string());
    }
    (cfg_str(transient, store, url_path), cfg_str(&Value::Null, store, key_path).unwrap_or_default())
}

fn advised(store: &ConfigStore, error: &str, provider: &str, screen: &str) -> String {
    crate::modules::chat::turn_error::with_advice(error, provider, screen, &crate::config::locale::app_locale(store))
}

// === llm ==========================================================================================

/// Deixou de ser Ollama-only em 2026-09-22, no mesmo dia em que `chat/send.rs` passou a resolver os
/// 4 provedores. Antes disto o ramo recusava qualquer provedor != `ollama` — e teria continuado
/// recusando com a conversa já rodando em Gemini. É o mesmo defeito que o botão de STT teve nesta
/// rodada: **o teste de uma feature envelhece separado dela.**
///
/// Chama `run_turn_llm_raw_family` na família `Chat`, que resolve provedor e modelo pelo MESMO
/// caminho da conversa (a família `Background` iria para o modelo do papel de fundo). Se esta tela
/// resolvesse por conta própria, o botão poderia dar verde num provedor que o chat não usa.
async fn test_llm_connection(store: &ConfigStore, prompt: Option<&str>, transient: &Value) -> Value {
    let provider = cfg_str(transient, store, "llm.provider").or_else(|| cfg_str(transient, store, "provider")).unwrap_or_else(|| "ollama".to_string());

    // Espelha `prompt || 'Responda...'` do TS: só string vazia/ausente é falsy, sem trim — um
    // prompt custom em branco ainda é "fornecido pelo usuário", não o default.
    let has_custom_prompt = prompt.map(|p| !p.is_empty()).unwrap_or(false);
    let user_content = if has_custom_prompt { prompt.unwrap_or(LLM_DEFAULT_PROMPT) } else { LLM_DEFAULT_PROMPT };
    let (_handle, signal) = TurnAbortHandle::new();

    // Primeiro plano: o botão do usuário não entra na fila atrás de visão/reflexão/aprendizado.
    match turn::run_as_foreground(turn::run_turn_llm_raw_family(turn::PromptFamily::Chat, store, None, user_content, signal, &NullObserver)).await {
        Ok(result) => {
            let normalized = result.text.trim().to_string();
            if normalized.is_empty() {
                return named_fail(format!("O modelo ({provider}) respondeu vazio. Escolha outro modelo nesta aba."));
            }
            if !has_custom_prompt && !normalized.to_uppercase().contains("MIKA_OK") {
                return named_fail(mask_secret(format!("LLM respondeu fora do contrato ({provider}). Resposta: {normalized}"), store));
            }
            named_ok(normalized)
        }
        Err(err) => named_fail(mask_secret(format!("Falha ao validar LLM: {}", advised(store, &err.to_string(), &provider, "settings.llm.tab.label")), store)),
    }
}

// === mika.embeddings ==============================================================================

/// Os 4 provedores têm cliente real desde 2026-09-24 (`memory/episodic/embedding.rs::test_embedding`,
/// mesmo transporte que `generate_embedding` usa em produção, escolhido pela MESMA tabela
/// `resolve_embedding_target` — a tela nunca resolve o provedor por conta própria). `endpoint_and_key`
/// resolve `base_url`/`api_key` pelo par correto de cada provider (nunca a chave salva de um provider
/// diferente do endereço pedido — "par assimétrico endereço↔credencial"). Passa pelo mesmo chokepoint
/// de privacidade do resto do processo (`assert_network_allowed`) ANTES de qualquer rede, quando o
/// provider tem endereço fixo (Google/OpenRouter) o gate é contra essa URL fixa — nunca loopback,
/// então modo offline sempre bloqueia os dois, igual à produção.
async fn test_embedding_connection(store: &ConfigStore, prompt: Option<&str>, transient: &Value) -> Value {
    let provider = cfg_str(transient, store, "llm.embeddingProvider").unwrap_or_else(|| "local".to_string());
    let model = cfg_str(transient, store, "llm.embeddingModel").unwrap_or_default();

    let (base_url, api_key, guard_url) = match provider.as_str() {
        // In-process e5: loopback guard, same as `resolve_embedding_target`, so offline mode allows it.
        "local" => (String::new(), String::new(), "http://127.0.0.1".to_string()),
        "ollama" => {
            let (base_url, api_key) = endpoint_and_key(transient, store, "apiKeys.ollamaBaseUrl", "apiKeys.ollamaApiKey");
            let base_url = base_url.filter(|s| !s.is_empty()).unwrap_or_else(|| crate::config::schemas::llm_defaults::OLLAMA_BASE_URL.to_string());
            let guard_url = base_url.clone();
            (base_url, api_key, guard_url)
        }
        "google" => {
            let api_key = cfg_str(transient, store, "apiKeys.googleAI").unwrap_or_default();
            (String::new(), api_key, crate::config::schemas::provider_endpoints::GOOGLE_AI_ORIGIN.to_string())
        }
        "openrouter" => {
            let api_key = cfg_str(transient, store, "apiKeys.openrouter").unwrap_or_default();
            (String::new(), api_key, crate::config::schemas::provider_endpoints::OPENROUTER_ORIGIN.to_string())
        }
        "openaiCompatible" => {
            let (base_url, api_key) = endpoint_and_key(transient, store, "apiKeys.openaiCompatibleBaseUrl", "apiKeys.openaiCompatibleApiKey");
            let base_url = base_url.unwrap_or_default();
            if base_url.is_empty() {
                return named_fail("OpenAI-compatible: baseUrl não configurado".to_string());
            }
            let guard_url = base_url.clone();
            (base_url, api_key, guard_url)
        }
        "unsloth" => {
            let (base_url, api_key) = endpoint_and_key(transient, store, "apiKeys.unslothBaseUrl", "apiKeys.unslothApiKey");
            let base_url = base_url.filter(|s| !s.is_empty()).unwrap_or_else(|| crate::modules::llm::UNSLOTH_DEFAULT_BASE_URL.to_string());
            let guard_url = base_url.clone();
            (base_url, api_key, guard_url)
        }
        other => return named_fail(format!("Provedor de embeddings \"{other}\" não reconhecido.")),
    };

    if let Err(err) = crate::modules::privacy::assert_network_allowed(store, &guard_url, "settings:test:embeddings") {
        return named_fail(err);
    }

    let has_custom_prompt = prompt.map(|p| !p.is_empty()).unwrap_or(false);
    let content = if has_custom_prompt { prompt.unwrap_or_default() } else { "teste de conexão de embeddings da Mika" };

    match crate::modules::memory::episodic::test_embedding(&provider, &base_url, &api_key, &model, content).await {
        Ok(vector) => named_ok(format!("Embedding gerado com {} dimensões.", vector.len())),
        Err(err) => named_fail(mask_secret(format!("Falha ao validar embeddings: {}", advised(store, &err, &provider, "settings.embeddings.tab.label")), store)),
    }
}

// === despacho ======================================================================================

/// Porte de `ipc/settings.ts` (rota `pluginTest`) + `executePluginTest`. `cache_dir` já resolvido
/// pelo chamador (mesmo padrão de `speak_tool::run_speak` — `AppHandle` só existe na borda do boot,
/// nunca aqui, para o caminho continuar testável sem montar um app Tauri).
pub async fn dispatch(store: &ConfigStore, ctx: &InvokeContext, cache_dir: &Path, payload: &Value) -> Result<Value, String> {
    super::handlers::assert_owner_surface(ctx, "pluginTest")?;

    let raw_plugin_id = payload.get("pluginId").and_then(Value::as_str).filter(|s| !s.is_empty());
    let tab_id = payload.get("tabId").and_then(Value::as_str).filter(|s| !s.is_empty());
    let prompt = payload.get("prompt").and_then(Value::as_str);
    let transient = payload.get("config").cloned().unwrap_or_else(|| json!({}));

    let Some(plugin_id) = raw_plugin_id.or(tab_id) else {
        return Ok(named_fail("Nenhum plugin especificado para teste.".to_string()));
    };

    if plugin_id == "mika.voice" {
        return Ok(test_voice_connection(store, cache_dir, tab_id, &transient).await);
    }
    if matches!(plugin_id, "llm" | "mika.llm") || tab_id == Some("llm") {
        return Ok(test_llm_connection(store, prompt, &transient).await);
    }
    if plugin_id == "mika.embeddings" || tab_id == Some("embeddings") {
        return Ok(test_embedding_connection(store, prompt, &transient).await);
    }

    // Branch and not a handler: its two tabs share the pluginId, and a handler never sees the tabId.
    if plugin_id == "mika.integrations" {
        return Ok(crate::modules::integrations::plugin_test::run(store, cache_dir.parent().unwrap_or(cache_dir), tab_id).await);
    }

    // `<plugin>/<tab>` first: a plugin with two tabs answers for the one on screen.
    let own_tab = tab_id.and_then(|tab| registry().get(&format!("{plugin_id}/{tab}")));
    match own_tab.or_else(|| registry().get(plugin_id)) {
        Some(handler) => Ok(handler.call(prompt).await),
        None => Ok(named_fail(format!("Plugin \"{plugin_id}\" não tem teste de conexão portado para Rust ainda."))),
    }
}

#[cfg(test)]
#[path = "plugin_test_tests.rs"]
mod tests;
