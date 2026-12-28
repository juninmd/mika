//! `topP`/`enableThinking`/`thinkingMaxTokens` no dialeto de cada provedor remoto.
//!
//! Antes, só `openaiCompatible` recebia algo (`chat_template_kwargs`): os três controles da aba LLM
//! não tinham efeito nenhum com Google/OpenRouter. Cada provedor fala um formato próprio, e mandar
//! o campo errado é 400, não parâmetro ignorado — então raciocínio só sai quando o PERFIL do modelo
//! ([`ModelProfile`], perguntado ao provedor) confirma suporte. Perfil desconhecido = não envia.
//!
//! - OpenRouter: `provider: {zdr, data_collection:"deny"}` sempre (política de dados, ver
//!   [`openrouter`]), `top_p` e `reasoning`, conforme o que o modelo declara no catálogo
//!   ([`ReasoningControl`]): desligado manda `{enabled:false}`, ou o menor `effort` listado quando o
//!   raciocínio é obrigatório (`enabled:false` seria 400); ligado manda `{max_tokens}` só a quem
//!   aceita orçamento. Nenhuma regra por nome de modelo.
//! - Google: `generationConfig.topP` e `generationConfig.thinkingConfig`, conforme o que a lista pública
//!   de modelos diz do modelo ([`crate::modules::llm::public_catalog`]; a API do Google só declara
//!   `thinking: bool`). Quem aceita orçamento recebe `thinkingBudget` dentro da faixa dele, e 0 só se dá
//!   para desligar; quem aceita níveis recebe o menor quando desligado; ligado, fica no default, ou em `high` se o default não pensa.
//!   Ligado leva `includeThoughts`: sem ele o Gemini pensa mas não devolve o que pensou (tela de Memória).
//! - openaiCompatible (llama.cpp/vLLM): `top_p` e `chat_template_kwargs.enable_thinking=false`; o
//!   template não tem orçamento de raciocínio, então `thinkingMaxTokens` não se aplica.

use serde_json::{json, Map, Value};

use crate::config::store::ConfigStore;
use crate::modules::llm::model_profile::{ModelProfile, ReasoningControl};

#[derive(Debug, Clone, PartialEq)]
pub struct SamplingSettings {
    pub top_p: Option<f64>,
    pub enable_thinking: bool,
    pub thinking_max_tokens: u64,
}

impl SamplingSettings {
    pub fn from_store(store: &ConfigStore) -> Self {
        Self {
            top_p: store.get("llm.topP").and_then(|v| v.as_f64()),
            enable_thinking: store.get("llm.enableThinking").and_then(|v| v.as_bool()).unwrap_or(false),
            thinking_max_tokens: store.get("llm.thinkingMaxTokens").and_then(|v| v.as_f64()).map_or(4096, |n| n as u64),
        }
    }
}

/// Maior orçamento de raciocínio que o modelo aceita: o teto dele e a saída máxima do perfil.
pub fn thinking_budget_cap(profile: &ModelProfile) -> u64 {
    let range = profile.reasoning_control.as_ref().and_then(|control| control.budget_range);
    range.map_or(u64::MAX, |(_, max)| max).min(profile.max_output_tokens.unwrap_or(u64::MAX))
}

/// O turno manda `llm.thinkingMaxTokens` a este modelo? `None` = o provedor não disse. Sem isto a tela
/// oferecia o slider de orçamento a Gemini 3+, que só recebe nível.
pub fn takes_thinking_budget(profile: &ModelProfile) -> Option<bool> {
    profile.reasoning_control.as_ref().map(|control| control.budget)
}

fn thinking_budget(settings: &SamplingSettings, profile: &ModelProfile) -> u64 {
    let least = profile.reasoning_control.as_ref().and_then(|control| control.budget_range).map_or(0, |(min, _)| min);
    settings.thinking_max_tokens.max(least).min(thinking_budget_cap(profile))
}

/// Política de dados carimbada em TODO pedido ao OpenRouter (chat e visão): só endpoints com
/// retenção zero (`zdr`) e nenhum que colete dado para treino. É o par do filtro `?zdr=true` do
/// catálogo (`modules/llm.rs`): sem este campo no corpo, o filtro só esconde modelos e o pedido
/// continua livre para cair num endpoint que retém o conteúdo. A política só mora aqui (a constante
/// TS `OPENROUTER_PRIVACY` era código morto e saiu); o teste de `brain::turn` prova o corpo no fio.
fn openrouter(settings: &SamplingSettings, profile: &ModelProfile, params: &mut Map<String, Value>) {
    params.insert("provider".into(), json!({ "zdr": true, "data_collection": "deny" }));
    if let Some(top_p) = settings.top_p.filter(|_| profile.top_p != Some(false)) {
        params.insert("top_p".into(), json!(top_p));
    }
    let control = profile.reasoning_control.as_ref().filter(|_| profile.reasoning == Some(true));
    if let Some(reasoning) = control.and_then(|control| openrouter_reasoning(control, thinking_budget(settings, profile), settings)) {
        params.insert("reasoning".into(), reasoning);
    }
}

/// Sem desligar de fato, um modelo que pensa por padrão (DeepSeek 4.1 Flash em `high`) gastava os 512
/// tokens da visão raciocinando e devolvia análise vazia.
fn openrouter_reasoning(control: &ReasoningControl, budget: u64, settings: &SamplingSettings) -> Option<Value> {
    if settings.enable_thinking {
        return Some(if control.budget { json!({ "max_tokens": budget }) } else { json!({ "enabled": true }) });
    }
    if !control.mandatory {
        return Some(json!({ "enabled": false }));
    }
    control.efforts.last().map(|lowest| json!({ "effort": lowest }))
}

fn google(settings: &SamplingSettings, profile: &ModelProfile, params: &mut Map<String, Value>) {
    let mut config = Map::new();
    if let Some(top_p) = settings.top_p {
        config.insert("topP".into(), json!(top_p));
    }
    if let Some(thinking) = google_thinking(settings, profile).filter(|_| profile.reasoning == Some(true)) {
        config.insert("thinkingConfig".into(), thinking);
    }
    if !config.is_empty() {
        params.insert("generationConfig".into(), Value::Object(config));
    }
}

/// `None` deixa o default do modelo: nada declarado, ou não dá para desligar.
fn google_thinking(settings: &SamplingSettings, profile: &ModelProfile) -> Option<Value> {
    let control = profile.reasoning_control.as_ref();
    let by_budget = control.is_some_and(|control| control.budget);
    if settings.enable_thinking {
        let mut thinking = json!({ "includeThoughts": true });
        if by_budget {
            thinking["thinkingBudget"] = json!(thinking_budget(settings, profile));
        } else if let Some(level) = control.and_then(|control| control.level_to_think.as_ref()) {
            thinking["thinkingLevel"] = json!(level);
        }
        return Some(thinking);
    }
    let control = control?;
    if by_budget {
        return (!control.mandatory).then(|| json!({ "thinkingBudget": 0 }));
    }
    let lowest = if control.mandatory { control.efforts.last()?.as_str() } else { "minimal" };
    Some(json!({ "thinkingLevel": lowest }))
}

fn openai_compatible(settings: &SamplingSettings, params: &mut Map<String, Value>) {
    if let Some(top_p) = settings.top_p {
        params.insert("top_p".into(), json!(top_p));
    }
    if !settings.enable_thinking {
        params.insert("chat_template_kwargs".into(), json!({ "enable_thinking": false }));
    }
}

/// Parâmetros de amostragem/raciocínio de um provedor remoto. Ollama tem caminho próprio
/// (`turn::build_ollama_additional_params`) porque `num_ctx`/`think` são do dialeto dele.
pub fn remote_params(provider: &str, settings: &SamplingSettings, profile: &ModelProfile) -> Map<String, Value> {
    let mut params = Map::new();
    match provider {
        "openrouter" => openrouter(settings, profile, &mut params),
        "google" => google(settings, profile, &mut params),
        "openaiCompatible" => openai_compatible(settings, &mut params),
        // Só `top_p`, que é campo padrão da API OpenAI. `chat_template_kwargs` é dialeto do
        // llama-server cru: o Unsloth fica na frente dele e a doc não diz que repassa campo
        // desconhecido, então não mando o que não consegui verificar (corpo inválido derruba o turno).
        "unsloth" => {
            if let Some(top_p) = settings.top_p {
                params.insert("top_p".into(), json!(top_p));
            }
        }
        _ => {}
    }
    params
}

#[cfg(test)]
mod tests {
    use super::*;

    fn zdr() -> Value {
        json!({ "zdr": true, "data_collection": "deny" })
    }

    fn settings(enable_thinking: bool) -> SamplingSettings {
        SamplingSettings { top_p: Some(0.9), enable_thinking, thinking_max_tokens: 2048 }
    }

    fn reasoning_model() -> ModelProfile {
        ModelProfile { reasoning: Some(true), top_p: Some(true), ..Default::default() }
    }

    /// A model as the turn sees it: Google says that it thinks, the public list says how.
    fn gemini(model: &str) -> ModelProfile {
        crate::modules::llm::public_catalog::fill("google", model, reasoning_model())
    }

    #[test]
    fn unsloth_gets_only_the_standard_top_p_never_the_llama_server_dialect() {
        let params = remote_params("unsloth", &settings(false), &ModelProfile::default());
        assert_eq!(params.get("top_p"), Some(&json!(0.9)));
        assert!(!params.contains_key("chat_template_kwargs"));
        assert!(!params.contains_key("id_slot"));
    }

    /// O que o catálogo do OpenRouter declara em `reasoning`, com os níveis do maior para o menor.
    fn declared(mandatory: bool, efforts: &[&str], budget: bool) -> ModelProfile {
        let efforts = efforts.iter().map(|e| e.to_string()).collect();
        ModelProfile { reasoning_control: Some(ReasoningControl { mandatory, efforts, budget, budget_range: None, level_to_think: None }), ..reasoning_model() }
    }

    /// Defeito real: o DeepSeek 4.1 Flash pensa em `high` por padrão e nada o desligava, porque a
    /// regra só conhecia nomes da família Gemini. O nome aqui é inventado de propósito.
    #[test]
    fn openrouter_turns_thinking_off_on_any_model_that_declares_it_optional() {
        let off = remote_params("openrouter", &settings(false), &declared(false, &["max", "high", "none"], false));
        assert_eq!(Value::Object(off), json!({ "provider": zdr(), "top_p": 0.9, "reasoning": { "enabled": false } }));
    }

    /// Raciocínio obrigatório recusa `{enabled:false}` com 400: desce ao menor nível que o modelo lista.
    #[test]
    fn openrouter_asks_a_mandatory_reasoning_model_for_its_lowest_listed_effort() {
        let off = remote_params("openrouter", &settings(false), &declared(true, &["high", "medium", "low"], false));
        assert_eq!(off["reasoning"], json!({ "effort": "low" }));
        let unlisted = remote_params("openrouter", &settings(false), &declared(true, &[], false));
        assert!(!unlisted.contains_key("reasoning"), "sem nível declarado fica o default do modelo");
    }

    #[test]
    fn openrouter_sends_a_token_budget_only_to_a_model_that_accepts_one() {
        let budgeted = remote_params("openrouter", &settings(true), &declared(false, &[], true));
        assert_eq!(budgeted["reasoning"], json!({ "max_tokens": 2048 }));
        let by_effort = remote_params("openrouter", &settings(true), &declared(false, &["high", "low"], false));
        assert_eq!(by_effort["reasoning"], json!({ "enabled": true }));
    }

    /// Slider vai a 100000; Gemini recusa orçamento acima do teto da família e o perfil limita a saída.
    #[test]
    fn thinking_budget_is_capped_at_the_family_limit_and_the_model_output() {
        let big = SamplingSettings { thinking_max_tokens: 100_000, ..settings(true) };
        let flash = remote_params("google", &big, &gemini("gemini-2.5-flash"));
        assert_eq!(flash["generationConfig"]["thinkingConfig"]["thinkingBudget"], json!(24_576));
        let pro = remote_params("google", &big, &gemini("gemini-2.5-pro"));
        assert_eq!(pro["generationConfig"]["thinkingConfig"]["thinkingBudget"], json!(32_768));
        let small_output = ModelProfile { max_output_tokens: Some(8_000), ..declared(false, &[], true) };
        let routed = remote_params("openrouter", &big, &small_output);
        assert_eq!(routed["reasoning"], json!({ "max_tokens": 8_000 }));
    }

    /// `reasoning` para modelo sem raciocínio é 400 no OpenRouter — nem perfil desconhecido arrisca.
    #[test]
    fn openrouter_never_sends_reasoning_or_top_p_the_model_does_not_accept() {
        let plain = ModelProfile { reasoning: Some(false), top_p: Some(false), ..Default::default() };
        let gemma = remote_params("openrouter", &settings(false), &plain);
        assert_eq!(Value::Object(gemma), json!({ "provider": zdr() }));
        let unknown = remote_params("openrouter", &settings(false), &ModelProfile::default());
        assert_eq!(Value::Object(unknown), json!({ "provider": zdr(), "top_p": 0.9 }));
    }

    #[test]
    fn google_sends_top_p_and_thinking_budget_inside_generation_config() {
        let on = remote_params("google", &settings(true), &gemini("gemini-2.5-pro"));
        assert_eq!(Value::Object(on), json!({ "generationConfig": { "topP": 0.9, "thinkingConfig": { "thinkingBudget": 2048, "includeThoughts": true } } }));
        let off = remote_params("google", &settings(false), &gemini("gemini-2.5-flash"));
        assert_eq!(off["generationConfig"]["thinkingConfig"], json!({ "thinkingBudget": 0 }));
    }

    /// 2.5 Pro recusa budget 0: desligado = default do modelo.
    #[test]
    fn google_never_sends_a_zero_budget_to_a_model_that_cannot_turn_thinking_off() {
        let off = remote_params("google", &settings(false), &gemini("gemini-2.5-pro"));
        assert_eq!(Value::Object(off), json!({ "generationConfig": { "topP": 0.9 } }));
    }

    /// Gemini 3+ pensa por padrão (3.8 Flash em `medium`: segundos até o primeiro token de voz) e só
    /// aceita `thinkingLevel`. Desligado = o menor nível que o modelo aceita; `minimal` no 3.8 Flash
    /// e nos Pro é erro 400 (tabela em ai.google.dev/gemini-api/docs/thinking).
    #[test]
    fn google_asks_gemini_3_for_its_lowest_thinking_level_when_thinking_is_off() {
        let level = |model: &str| {
            let off = remote_params("google", &settings(false), &gemini(model));
            off["generationConfig"]["thinkingConfig"].clone()
        };
        for model in ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3-flash-preview", "gemini-3.1-flash-lite"] {
            assert_eq!(level(model), json!({ "thinkingLevel": "minimal" }), "{model}");
        }
        for model in ["gemini-3.8-flash", "gemini-3.1-pro-preview", "gemini-3-pro-preview", "gemini-4-argon"] {
            assert_eq!(level(model), json!({ "thinkingLevel": "low" }), "{model}");
        }
    }

    /// `thinkingBudget` junto de um modelo Gemini 3+ é o parâmetro legado: ligado = default do modelo.
    #[test]
    fn google_never_sends_the_legacy_budget_to_gemini_3_or_newer() {
        let on = remote_params("google", &settings(true), &gemini("gemini-3.8-flash"));
        assert_eq!(Value::Object(on), json!({ "generationConfig": { "topP": 0.9, "thinkingConfig": { "includeThoughts": true } } }));
    }

    /// A model that stays at `minimal` unless asked did not think with the switch on.
    #[test]
    fn google_asks_a_model_that_is_silent_by_default_to_think() {
        let on = remote_params("google", &settings(true), &gemini("gemini-3.5-flash-lite"));
        assert_eq!(on["generationConfig"]["thinkingConfig"], json!({ "thinkingLevel": "high", "includeThoughts": true }));
    }

    #[test]
    fn openai_compatible_keeps_the_template_switch_and_gains_top_p() {
        let off = remote_params("openaiCompatible", &settings(false), &ModelProfile::default());
        assert_eq!(Value::Object(off), json!({ "top_p": 0.9, "chat_template_kwargs": { "enable_thinking": false } }));
        let on = remote_params("openaiCompatible", &settings(true), &ModelProfile::default());
        assert_eq!(Value::Object(on), json!({ "top_p": 0.9 }));
    }
}
