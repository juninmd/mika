//! Protocolo ACP/JSON-RPC 2.0 em stdio: classificação de linhas, parsing de capabilities de
//! `initialize`/`session/new` (`models`, `modes`, `configOptions`) e tradução dos `session/update`.

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

/// Classificação de uma linha JSON-RPC vinda do agente. O `id` é normalizado para string porque o
/// protocolo aceita número ou string — o mapa de pendências usa a mesma chave normalizada.
#[derive(Debug, Clone, PartialEq)]
pub enum Inbound {
    Response { id: String, result: Result<Value, String> },
    Notification { method: String, params: Value },
    Request { id: Value, method: String, params: Value },
    Ignore,
}

pub fn id_key(id: &Value) -> Option<String> {
    match id {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

fn error_message(err: &Value) -> String {
    let message = err.get("message").and_then(Value::as_str).unwrap_or("erro do agente");
    match err.get("code").and_then(Value::as_i64) {
        Some(code) => format!("{message} (code {code})"),
        None => message.to_string(),
    }
}

pub fn classify(line: &str) -> Inbound {
    let Ok(msg) = serde_json::from_str::<Value>(line) else { return Inbound::Ignore };
    let method = msg.get("method").and_then(Value::as_str);
    let id = msg.get("id").filter(|value| !value.is_null());
    match (method, id) {
        (Some(method), Some(id)) => Some(id_key(id)).map_or(Inbound::Ignore, |_| Inbound::Request {
            id: id.clone(),
            method: method.to_string(),
            params: msg.get("params").cloned().unwrap_or(Value::Null),
        }),
        (Some(method), None) => Inbound::Notification { method: method.to_string(), params: msg.get("params").cloned().unwrap_or(Value::Null) },
        (None, Some(id)) => {
            let Some(key) = id_key(id) else { return Inbound::Ignore };
            let result = match msg.get("error").filter(|value| !value.is_null()) {
                Some(error) => Err(error_message(error)),
                None => Ok(msg.get("result").cloned().unwrap_or(Value::Null)),
            };
            Inbound::Response { id: key, result }
        }
        _ => Inbound::Ignore,
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ModelInfo {
    pub id: String,
    pub name: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ModeInfo {
    pub id: String,
    pub name: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigOptionChoice {
    pub value: Value,
    pub name: Option<String>,
    pub description: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ConfigOption {
    pub id: String,
    pub name: Option<String>,
    pub description: Option<String>,
    pub category: Option<String>,
    /// Campo `type` do protocolo (`select` etc.); o nome do campo Rust evita a palavra reservada.
    #[serde(rename = "type", default)]
    pub kind: Option<String>,
    pub current_value: Value,
    pub options: Vec<ConfigOptionChoice>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionModelState {
    pub available_models: Vec<ModelInfo>,
    pub current_model_id: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionModeState {
    pub available_modes: Vec<ModeInfo>,
    pub current_mode_id: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SessionCapabilities {
    pub models: SessionModelState,
    pub modes: SessionModeState,
    pub config_options: Vec<ConfigOption>,
}

impl SessionCapabilities {
    pub fn current_model(&self) -> Option<String> {
        self.models.current_model_id.clone().or_else(|| {
            self.config_option_for("model")
                .and_then(|option| option.current_value.as_str().map(str::to_string))
        })
    }

    pub fn current_mode(&self) -> Option<String> {
        self.modes.current_mode_id.clone().or_else(|| {
            self.config_option_for("mode")
                .and_then(|option| option.current_value.as_str().map(str::to_string))
        })
    }

    /// Opção de config da categoria pedida (`model`/`mode`) ou, no fallback, com esse `id`.
    pub fn config_option_for(&self, category: &str) -> Option<&ConfigOption> {
        self.config_options
            .iter()
            .find(|option| option.category.as_deref().is_some_and(|c| c.eq_ignore_ascii_case(category)))
            .or_else(|| self.config_options.iter().find(|option| option.id.eq_ignore_ascii_case(category)))
    }
}

fn model_list(value: &Value) -> Vec<ModelInfo> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let id = item.get("id").or_else(|| item.get("modelId")).and_then(Value::as_str)?;
            Some(ModelInfo {
                id: id.to_string(),
                name: item.get("name").and_then(Value::as_str).map(str::to_string),
                description: item.get("description").and_then(Value::as_str).map(str::to_string),
            })
        })
        .collect()
}

fn mode_list(value: &Value) -> Vec<ModeInfo> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            let id = item.get("id").or_else(|| item.get("modeId")).and_then(Value::as_str)?;
            Some(ModeInfo {
                id: id.to_string(),
                name: item.get("name").and_then(Value::as_str).map(str::to_string),
                description: item.get("description").and_then(Value::as_str).map(str::to_string),
            })
        })
        .collect()
}

fn config_choices(option: &Value) -> Vec<ConfigOptionChoice> {
    option
        .get("options")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|choice| {
            let value = choice.get("value").cloned()?;
            Some(ConfigOptionChoice {
                value,
                name: choice.get("name").and_then(Value::as_str).map(str::to_string),
                description: choice.get("description").and_then(Value::as_str).map(str::to_string),
            })
        })
        .collect()
}

pub fn parse_config_options(value: &Value) -> Vec<ConfigOption> {
    value
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|option| {
            let id = option.get("id").and_then(Value::as_str)?.to_string();
            Some(ConfigOption {
                id,
                name: option.get("name").and_then(Value::as_str).map(str::to_string),
                description: option.get("description").and_then(Value::as_str).map(str::to_string),
                category: option
                    .get("category")
                    .or_else(|| option.get("kind"))
                    .and_then(Value::as_str)
                    .map(str::to_string),
                kind: option
                    .get("type")
                    .or_else(|| option.get("kind"))
                    .and_then(Value::as_str)
                    .map(str::to_string),
                current_value: option.get("currentValue").cloned().unwrap_or(Value::Null),
                options: config_choices(option),
            })
        })
        .collect()
}

pub fn parse_session_capabilities(result: &Value) -> SessionCapabilities {
    let models_value = result.get("models").unwrap_or(&Value::Null);
    let models = if models_value.is_array() {
        SessionModelState { available_models: model_list(models_value), current_model_id: None }
    } else if models_value.is_object() {
        SessionModelState {
            available_models: model_list(models_value.get("availableModels").unwrap_or(&Value::Null)),
            current_model_id: models_value
                .get("currentModelId")
                .or_else(|| models_value.get("currentModel"))
                .and_then(Value::as_str)
                .map(str::to_string),
        }
    } else {
        SessionModelState::default()
    };
    let modes_value = result.get("modes").unwrap_or(&Value::Null);
    let modes = if modes_value.is_array() {
        SessionModeState { available_modes: mode_list(modes_value), current_mode_id: None }
    } else if modes_value.is_object() {
        SessionModeState {
            available_modes: mode_list(modes_value.get("availableModes").unwrap_or(&Value::Null)),
            current_mode_id: modes_value
                .get("currentModeId")
                .or_else(|| modes_value.get("currentMode"))
                .and_then(Value::as_str)
                .map(str::to_string),
        }
    } else {
        SessionModeState::default()
    };
    let config_options = parse_config_options(result.get("configOptions").unwrap_or(&Value::Null));
    SessionCapabilities { models, modes, config_options }
}

/// Merge de um resultado de `session/set_config_option` (que pode devolver `configOptions` novos)
/// sobre o estado em memória. Sem isso a UI continuaria mostrando o valor antigo após a troca.
pub fn merge_config_option_result(caps: &mut SessionCapabilities, result: &Value) {
    if result.get("configOptions").is_some_and(Value::is_array) {
        caps.config_options = parse_config_options(&result["configOptions"]);
        if let Some(option) = caps.config_option_for("model") {
            if let Some(model) = option.current_value.as_str() {
                caps.models.current_model_id = Some(model.to_string());
            }
        }
        if let Some(option) = caps.config_option_for("mode") {
            if let Some(mode) = option.current_value.as_str() {
                caps.modes.current_mode_id = Some(mode.to_string());
            }
        }
        return;
    }
    let parsed = parse_session_capabilities(result);
    if !parsed.config_options.is_empty() {
        caps.config_options = parsed.config_options;
    }
    if !parsed.models.available_models.is_empty() || parsed.models.current_model_id.is_some() {
        caps.models = parsed.models;
    }
    if !parsed.modes.available_modes.is_empty() || parsed.modes.current_mode_id.is_some() {
        caps.modes = parsed.modes;
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct InitializeInfo {
    pub protocol_version: u64,
    pub agent_capabilities: Value,
    pub load_session: bool,
    pub resume_session: bool,
    pub prompt_capabilities: Value,
    pub name: String,
    pub version: String,
    pub title: Option<String>,
}

/// Lê o resultado de `initialize`. `agentCapabilities.loadSession` (ou o alias `resumeSession` de
/// harnesses mais antigos) decide se `session/load` pode ser tentado em `resume`.
pub fn parse_initialize_result(result: &Value) -> InitializeInfo {
    let caps = result.get("agentCapabilities").cloned().unwrap_or_else(|| json!({}));
    let agent_info = result.get("agentInfo").unwrap_or(&Value::Null);
    let name = agent_info
        .get("name")
        .or_else(|| result.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string();
    let version = agent_info
        .get("version")
        .or_else(|| result.get("version"))
        .and_then(Value::as_str)
        .unwrap_or("unknown")
        .to_string();
    let title = agent_info.get("title").and_then(Value::as_str).map(str::to_string);
    InitializeInfo {
        protocol_version: result.get("protocolVersion").and_then(Value::as_u64).unwrap_or(1),
        load_session: caps.get("loadSession").and_then(Value::as_bool).unwrap_or(false),
        resume_session: caps.get("resumeSession").and_then(Value::as_bool).unwrap_or(false),
        prompt_capabilities: caps.get("promptCapabilities").cloned().unwrap_or(Value::Null),
        agent_capabilities: caps,
        name,
        version,
        title,
    }
}

fn content_text(update: &Value) -> Option<String> {
    let content = update.get("content")?;
    if let Some(text) = content.get("text").and_then(Value::as_str) {
        return Some(text.to_string());
    }
    content
        .as_array()
        .into_iter()
        .flatten()
        .find_map(|block| block.get("text").and_then(Value::as_str).map(str::to_string))
}

/// Traduz `params` de `session/update` para um payload isolado de streaming (sem entrar no texto da
/// fala da Mika, TTS ou memória pós-turno). Preserva o objeto `update` cru e expõe `kind`, `text`
/// e `sessionId` no topo para o renderer não precisar reinterpretar o protocolo.
pub fn translate_session_update(params: &Value) -> Option<Value> {
    let update = params.get("update")?.as_object()?;
    let kind = update.get("sessionUpdate")?.as_str()?.to_string();
    let raw = Value::Object(update.clone());
    let text = content_text(&raw);
    let mut payload = json!({
        "kind": kind,
        "sessionId": params.get("sessionId").cloned().unwrap_or(Value::Null),
        "update": raw,
    });
    if let Some(text) = text {
        payload["text"] = Value::String(text);
    }
    Some(payload)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classify_sorts_responses_notifications_and_requests_with_string_or_number_ids() {
        assert_eq!(
            classify(r#"{"jsonrpc":"2.0","id":2,"result":{"sessionId":"s"}}"#),
            Inbound::Response { id: "2".into(), result: Ok(json!({"sessionId":"s"})) }
        );
        assert_eq!(
            classify(r#"{"jsonrpc":"2.0","id":"req-1","result":{"ok":true}}"#),
            Inbound::Response { id: "req-1".into(), result: Ok(json!({"ok":true})) }
        );
        match classify(r#"{"jsonrpc":"2.0","id":3,"error":{"code":-32601,"message":"boom"}}"#) {
            Inbound::Response { id, result: Err(message) } => {
                assert_eq!(id, "3");
                assert!(message.contains("boom"), "{message}");
            }
            other => panic!("esperava Response erro, veio {other:?}"),
        }
        let chunk = r#"{"jsonrpc":"2.0","method":"session/update","params":{"update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"feito"}}}}"#;
        assert!(matches!(classify(chunk), Inbound::Notification { method, .. } if method == "session/update"));
        let permission = classify(r#"{"jsonrpc":"2.0","id":"p1","method":"session/request_permission","params":{"options":[]}}"#);
        assert!(matches!(permission, Inbound::Request { id, method, .. } if id == json!("p1") && method == "session/request_permission"));
        assert_eq!(classify("not json"), Inbound::Ignore);
    }

    #[test]
    fn initialize_capabilities_are_parsed() {
        let result = json!({
            "protocolVersion": 1,
            "agentCapabilities": { "loadSession": true, "promptCapabilities": { "image": true } },
            "agentInfo": { "name": "Mock", "version": "1.2.3", "title": "Mock Agent" }
        });
        let info = parse_initialize_result(&result);
        assert_eq!(info.protocol_version, 1);
        assert!(info.load_session);
        assert_eq!(info.name, "Mock");
        assert_eq!(info.version, "1.2.3");
        assert_eq!(info.title.as_deref(), Some("Mock Agent"));
        assert_eq!(info.prompt_capabilities["image"], json!(true));
    }

    #[test]
    fn session_capabilities_parse_models_modes_and_config_options() {
        let result = json!({
            "sessionId": "s1",
            "models": {
                "availableModels": [
                    { "id": "sonnet", "name": "Sonnet", "description": "fast" },
                    { "modelId": "opus", "name": "Opus" }
                ],
                "currentModelId": "sonnet"
            },
            "modes": {
                "availableModes": [{ "id": "code", "name": "Code" }],
                "currentModeId": "code"
            },
            "configOptions": [
                { "id": "model", "category": "model", "type": "select", "currentValue": "sonnet", "options": [{ "value": "sonnet", "name": "Sonnet" }] },
                { "id": "mode", "category": "mode", "type": "select", "currentValue": "code", "options": [{ "value": "code" }] }
            ]
        });
        let caps = parse_session_capabilities(&result);
        assert_eq!(caps.models.available_models.len(), 2);
        assert_eq!(caps.models.current_model_id.as_deref(), Some("sonnet"));
        assert_eq!(caps.modes.current_mode_id.as_deref(), Some("code"));
        assert_eq!(caps.config_option_for("model").unwrap().id, "model");
        assert_eq!(caps.current_mode().as_deref(), Some("code"));
    }

    #[test]
    fn updates_are_translated_for_all_stream_kinds() {
        let params = json!({"sessionId": "s1", "update": {"sessionUpdate": "agent_thought_chunk", "content": {"type": "text", "text": "pensei"}}});
        let translated = translate_session_update(&params).unwrap();
        assert_eq!(translated["kind"], json!("agent_thought_chunk"));
        assert_eq!(translated["text"], json!("pensei"));
        assert_eq!(translated["sessionId"], json!("s1"));

        let plan = json!({"sessionId": "s1", "update": {"sessionUpdate": "plan", "entries": [{"content": "a", "status": "pending"}]}});
        let translated = translate_session_update(&plan).unwrap();
        assert_eq!(translated["kind"], json!("plan"));
        assert_eq!(translated["update"]["entries"][0]["content"], json!("a"));
        assert!(translate_session_update(&json!({"sessionId": "s1"})).is_none());
    }

    #[test]
    fn config_option_result_updates_current_values() {
        let mut caps = SessionCapabilities::default();
        merge_config_option_result(
            &mut caps,
            &json!({"configOptions": [
                {"id": "model", "category": "model", "currentValue": "opus", "options": [{"value": "opus"}]},
                {"id": "mode", "category": "mode", "currentValue": "plan", "options": [{"value": "plan"}]}
            ]}),
        );
        assert_eq!(caps.current_model().as_deref(), Some("opus"));
        assert_eq!(caps.current_mode().as_deref(), Some("plan"));
    }
}
