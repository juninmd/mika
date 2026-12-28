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
//! - Google: `generationConfig.topP` e `generationConfig.thinkingConfig`. Gemini 2.5 usa
//!   `thinkingBudget`: desligar (budget 0) só existe na família `gemini-2.5-flash`, 2.5 Pro exige
//!   budget mínimo (desligado = default do modelo), e o orçamento é cortado no teto da família
//!   (Flash 24576, demais 32768): o slider vai a 100000. Gemini 3+ usa `thinkingLevel`: desligado
//!   pede o menor nível aceito (`minimal` ou `low`), ligado fica no default do modelo. É por nome
//!   porque a API do Google só declara `thinking: bool`, sem níveis nem orçamento. Ligado leva
//!   `includeThoughts`: sem ele o Gemini pensa mas não devolve o que pensou (tela de Memória).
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

fn google_can_disable_thinking(model: &str) -> bool {
    model.starts_with("gemini-2.5-flash")
}

/// Gemini 3 em diante (e Gemini 4): raciocínio por `thinkingLevel`; `thinkingBudget` é o parâmetro
/// legado do 2.5 e os dois juntos são 400.
fn gemini_uses_thinking_levels(gemini: &str) -> bool {
    gemini.starts_with("gemini-") && !gemini.starts_with("gemini-2.") && !gemini.starts_with("gemini-1.")
}

/// O menor nível que o modelo aceita. `minimal` é erro no 3.8 Flash, nos Pro e no Gemini 4
/// (tabela em ai.google.dev/gemini-api/docs/thinking); modelo fora da tabela recebe `low`, que todos
/// os de chat aceitam.
fn gemini_lowest_thinking_level(gemini: &str) -> &'static str {
    let accepts_minimal = gemini.contains("flash-lite") || ["gemini-3-flash", "gemini-3.5-flash", "gemini-3.6-flash"].iter().any(|family| gemini.starts_with(family));
    if accepts_minimal { "minimal" } else { "low" }
}

/// Maior orçamento de raciocínio que o modelo aceita: teto da família (id da API do Google) e saída
/// máxima do perfil. No OpenRouter o id é `google/...`, então só o perfil vale.
pub fn thinking_budget_cap(model: &str, profile: &ModelProfile) -> u64 {
    let family_cap = if model.starts_with("gemini-2.5-flash") { 24_576 } else if model.starts_with("gemini-") { 32_768 } else { u64::MAX };
    family_cap.min(profile.max_output_tokens.unwrap_or(u64::MAX))
}

/// O turno manda `llm.thinkingMaxTokens` a este modelo? `None` = o provedor não disse. Sem isto a tela
/// oferecia o slider de orçamento a Gemini 3+, que só recebe nível.
pub fn takes_thinking_budget(model: &str, profile: &ModelProfile) -> Option<bool> {
    if gemini_uses_thinking_levels(model) {
        return Some(false);
    }
    profile.reasoning_control.as_ref().map(|control| control.budget)
}

fn thinking_budget(model: &str, settings: &SamplingSettings, profile: &ModelProfile) -> u64 {
    settings.thinking_max_tokens.min(thinking_budget_cap(model, profile))
}

/// Política de dados carimbada em TODO pedido ao OpenRouter (chat e visão): só endpoints com
/// retenção zero (`zdr`) e nenhum que colete dado para treino. É o par do filtro `?zdr=true` do
/// catálogo (`modules/llm.rs`): sem este campo no corpo, o filtro só esconde modelos e o pedido
/// continua livre para cair num endpoint que retém o conteúdo. A política só mora aqui (a constante
/// TS `OPENROUTER_PRIVACY` era código morto e saiu); o teste de `brain::turn` prova o corpo no fio.
fn openrouter(model: &str, settings: &SamplingSettings, profile: &ModelProfile, params: &mut Map<String, Value>) {
    params.insert("provider".into(), json!({ "zdr": true, "data_collection": "deny" }));
    if let Some(top_p) = settings.top_p.filter(|_| profile.top_p != Some(false)) {
        params.insert("top_p".into(), json!(top_p));
    }
    let control = profile.reasoning_control.as_ref().filter(|_| profile.reasoning == Some(true));
    if let Some(reasoning) = control.and_then(|control| openrouter_reasoning(control, thinking_budget(model, settings, profile), settings)) {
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

fn google(model: &str, settings: &SamplingSettings, profile: &ModelProfile, params: &mut Map<String, Value>) {
    let mut config = Map::new();
    if let Some(top_p) = settings.top_p {
        config.insert("topP".into(), json!(top_p));
    }
    if gemini_uses_thinking_levels(model) {
        // Não depende do perfil: todo Gemini 3+ pensa por padrão, e ligado fica no default do modelo.
        let thinking = if settings.enable_thinking { json!({ "includeThoughts": true }) } else { json!({ "thinkingLevel": gemini_lowest_thinking_level(model) }) };
        config.insert("thinkingConfig".into(), thinking);
    } else if profile.reasoning == Some(true) {
        if settings.enable_thinking {
            config.insert("thinkingConfig".into(), json!({ "thinkingBudget": thinking_budget(model, settings, profile), "includeThoughts": true }));
        } else if google_can_disable_thinking(model) {
            config.insert("thinkingConfig".into(), json!({ "thinkingBudget": 0 }));
        }
    }
    if !config.is_empty() {
        params.insert("generationConfig".into(), Value::Object(config));
    }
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
pub fn remote_params(provider: &str, model: &str, settings: &SamplingSettings, profile: &ModelProfile) -> Map<String, Value> {
    let mut params = Map::new();
    match provider {
        "openrouter" => openrouter(model, settings, profile, &mut params),
        "google" => google(model, settings, profile, &mut params),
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

    #[test]
    fn unsloth_gets_only_the_standard_top_p_never_the_llama_server_dialect() {
        let params = remote_params("unsloth", "gemma", &settings(false), &ModelProfile::default());
        assert_eq!(params.get("top_p"), Some(&json!(0.9)));
        assert!(!params.contains_key("chat_template_kwargs"));
        assert!(!params.contains_key("id_slot"));
    }

    /// O que o catálogo do OpenRouter declara em `reasoning`, com os níveis do maior para o menor.
    fn declared(mandatory: bool, efforts: &[&str], budget: bool) -> ModelProfile {
        let efforts = efforts.iter().map(|e| e.to_string()).collect();
        ModelProfile { reasoning_control: Some(ReasoningControl { mandatory, efforts, budget }), ..reasoning_model() }
    }

    /// Defeito real: o DeepSeek 4.1 Flash pensa em `high` por padrão e nada o desligava, porque a
    /// regra só conhecia nomes da família Gemini. O nome aqui é inventado de propósito.
    #[test]
    fn openrouter_turns_thinking_off_on_any_model_that_declares_it_optional() {
        let off = remote_params("openrouter", "acme/new-model", &settings(false), &declared(false, &["max", "high", "none"], false));
        assert_eq!(Value::Object(off), json!({ "provider": zdr(), "top_p": 0.9, "reasoning": { "enabled": false } }));
    }

    /// Raciocínio obrigatório recusa `{enabled:false}` com 400: desce ao menor nível que o modelo lista.
    #[test]
    fn openrouter_asks_a_mandatory_reasoning_model_for_its_lowest_listed_effort() {
        let off = remote_params("openrouter", "acme/new-model", &settings(false), &declared(true, &["high", "medium", "low"], false));
        assert_eq!(off["reasoning"], json!({ "effort": "low" }));
        let unlisted = remote_params("openrouter", "acme/new-model", &settings(false), &declared(true, &[], false));
        assert!(!unlisted.contains_key("reasoning"), "sem nível declarado fica o default do modelo");
    }

    #[test]
    fn openrouter_sends_a_token_budget_only_to_a_model_that_accepts_one() {
        let budgeted = remote_params("openrouter", "acme/new-model", &settings(true), &declared(false, &[], true));
        assert_eq!(budgeted["reasoning"], json!({ "max_tokens": 2048 }));
        let by_effort = remote_params("openrouter", "acme/new-model", &settings(true), &declared(false, &["high", "low"], false));
        assert_eq!(by_effort["reasoning"], json!({ "enabled": true }));
    }

    /// Slider vai a 100000; Gemini recusa orçamento acima do teto da família e o perfil limita a saída.
    #[test]
    fn thinking_budget_is_capped_at_the_family_limit_and_the_model_output() {
        let big = SamplingSettings { thinking_max_tokens: 100_000, ..settings(true) };
        let flash = remote_params("google", "gemini-2.5-flash", &big, &reasoning_model());
        assert_eq!(flash["generationConfig"]["thinkingConfig"]["thinkingBudget"], json!(24_576));
        let pro = remote_params("google", "gemini-2.5-pro", &big, &reasoning_model());
        assert_eq!(pro["generationConfig"]["thinkingConfig"]["thinkingBudget"], json!(32_768));
        let small_output = ModelProfile { max_output_tokens: Some(8_000), ..declared(false, &[], true) };
        let routed = remote_params("openrouter", "anthropic/claude-sonnet-4", &big, &small_output);
        assert_eq!(routed["reasoning"], json!({ "max_tokens": 8_000 }));
    }

    /// `reasoning` para modelo sem raciocínio é 400 no OpenRouter — nem perfil desconhecido arrisca.
    #[test]
    fn openrouter_never_sends_reasoning_or_top_p_the_model_does_not_accept() {
        let plain = ModelProfile { reasoning: Some(false), top_p: Some(false), ..Default::default() };
        let gemma = remote_params("openrouter", "google/gemma-3-27b-it", &settings(false), &plain);
        assert_eq!(Value::Object(gemma), json!({ "provider": zdr() }));
        let unknown = remote_params("openrouter", "x/y", &settings(false), &ModelProfile::default());
        assert_eq!(Value::Object(unknown), json!({ "provider": zdr(), "top_p": 0.9 }));
    }

    #[test]
    fn google_sends_top_p_and_thinking_budget_inside_generation_config() {
        let on = remote_params("google", "gemini-2.5-pro", &settings(true), &reasoning_model());
        assert_eq!(Value::Object(on), json!({ "generationConfig": { "topP": 0.9, "thinkingConfig": { "thinkingBudget": 2048, "includeThoughts": true } } }));
        let off = remote_params("google", "gemini-2.5-flash", &settings(false), &reasoning_model());
        assert_eq!(off["generationConfig"]["thinkingConfig"], json!({ "thinkingBudget": 0 }));
    }

    /// 2.5 Pro recusa budget 0: desligado = default do modelo.
    #[test]
    fn google_never_sends_a_zero_budget_to_a_model_that_cannot_turn_thinking_off() {
        let off = remote_params("google", "gemini-2.5-pro", &settings(false), &reasoning_model());
        assert_eq!(Value::Object(off), json!({ "generationConfig": { "topP": 0.9 } }));
    }

    /// Gemini 3+ pensa por padrão (3.8 Flash em `medium`: segundos até o primeiro token de voz) e só
    /// aceita `thinkingLevel`. Desligado = o menor nível que o modelo aceita; `minimal` no 3.8 Flash
    /// e nos Pro é erro 400 (tabela em ai.google.dev/gemini-api/docs/thinking).
    #[test]
    fn google_asks_gemini_3_for_its_lowest_thinking_level_when_thinking_is_off() {
        let level = |model: &str| {
            let off = remote_params("google", model, &settings(false), &reasoning_model());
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
        let on = remote_params("google", "gemini-3.8-flash", &settings(true), &reasoning_model());
        assert_eq!(Value::Object(on), json!({ "generationConfig": { "topP": 0.9, "thinkingConfig": { "includeThoughts": true } } }));
    }

    #[test]
    fn openai_compatible_keeps_the_template_switch_and_gains_top_p() {
        let off = remote_params("openaiCompatible", "gemma", &settings(false), &ModelProfile::default());
        assert_eq!(Value::Object(off), json!({ "top_p": 0.9, "chat_template_kwargs": { "enable_thinking": false } }));
        let on = remote_params("openaiCompatible", "gemma", &settings(true), &ModelProfile::default());
        assert_eq!(Value::Object(on), json!({ "top_p": 0.9 }));
    }
}
