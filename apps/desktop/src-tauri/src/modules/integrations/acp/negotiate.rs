//! Negociação de modelo/modo depois de `session/new`: tenta `session/set_config_option`
//! (preferido), depois `session/set_model` / `session/set_mode`, e por fim aceita o preset que já
//! escolheu o modelo no spawn (args/env) quando o harness não expõe troca dinâmica. Valida o
//! modelo/modo pedido contra o que o harness anunciou antes de enviar qualquer prompt.

use std::time::Duration;

use serde_json::{json, Value};

use super::client::AcpClient;
use super::protocol::{merge_config_option_result, ConfigOption, SessionCapabilities};
use crate::modules::integrations::settings::AcpPreset;

const NEGOTIATION_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, Clone, Default, PartialEq)]
pub struct AppliedSelection {
    pub model: Option<String>,
    pub mode: Option<String>,
}

fn value_matches(choice: &Value, requested: &str) -> bool {
    choice.as_str().is_some_and(|text| text == requested) || choice.to_string().trim_matches('"') == requested
}

fn validate_option_choice(option: &ConfigOption, requested: &str, label: &str) -> Result<(), String> {
    if option.options.is_empty() {
        return Ok(());
    }
    if option.options.iter().any(|choice| value_matches(&choice.value, requested)) {
        return Ok(());
    }
    let available: Vec<String> = option.options.iter().map(|choice| choice.value.to_string()).collect();
    Err(format!("{label} '{requested}' não está disponível no harness; disponíveis: {}", available.join(", ")))
}

fn validate_model_list(caps: &SessionCapabilities, requested: &str) -> Result<(), String> {
    if caps.models.available_models.is_empty() {
        return Ok(());
    }
    if caps.models.available_models.iter().any(|model| model.id == requested) {
        return Ok(());
    }
    let available: Vec<&str> = caps.models.available_models.iter().map(|m| m.id.as_str()).collect();
    Err(format!("modelo '{requested}' não está disponível; disponíveis: {}", available.join(", ")))
}

fn validate_mode_list(caps: &SessionCapabilities, requested: &str) -> Result<(), String> {
    if caps.modes.available_modes.is_empty() {
        return Ok(());
    }
    if caps.modes.available_modes.iter().any(|mode| mode.id == requested) {
        return Ok(());
    }
    let available: Vec<&str> = caps.modes.available_modes.iter().map(|m| m.id.as_str()).collect();
    Err(format!("modo '{requested}' não está disponível; disponíveis: {}", available.join(", ")))
}

fn preset_models(preset: Option<&AcpPreset>, requested: &str) -> bool {
    preset.and_then(|preset| preset.model.as_deref()) == Some(requested)
}

fn preset_modes(preset: Option<&AcpPreset>, requested: &str) -> bool {
    preset.and_then(|preset| preset.mode.as_deref()) == Some(requested)
}

async fn apply_config_option(
    client: &AcpClient,
    session_id: &str,
    caps: &mut SessionCapabilities,
    option: ConfigOption,
    requested: &str,
    timeout: Duration,
) -> Result<(), String> {
    let result = client
        .request(
            "session/set_config_option",
            json!({ "sessionId": session_id, "configId": option.id, "value": requested }),
            timeout,
        )
        .await?;
    merge_config_option_result(caps, &result);
    Ok(())
}

async fn apply_model(
    client: &AcpClient,
    session_id: &str,
    caps: &mut SessionCapabilities,
    requested: &str,
    preset: Option<&AcpPreset>,
    timeout: Duration,
) -> Result<(), String> {
    if let Some(option) = caps.config_option_for("model").cloned() {
        validate_option_choice(&option, requested, "modelo")?;
        if apply_config_option(client, session_id, caps, option, requested, timeout).await.is_ok() {
            caps.models.current_model_id = Some(requested.to_string());
            return Ok(());
        }
    }
    if !caps.models.available_models.is_empty() || caps.models.current_model_id.is_some() {
        validate_model_list(caps, requested)?;
        match client
            .request("session/set_model", json!({ "sessionId": session_id, "modelId": requested }), timeout)
            .await
        {
            Ok(result) => {
                merge_config_option_result(caps, &result);
                caps.models.current_model_id = Some(requested.to_string());
                return Ok(());
            }
            Err(error) if preset_models(preset, requested) => {
                log::debug!("ACP set_model falhou, usando preset para modelo '{requested}': {error}");
                caps.models.current_model_id = Some(requested.to_string());
                return Ok(());
            }
            Err(error) => {
                return Err(format!("o harness recusou trocar para o modelo '{requested}': {error}"));
            }
        }
    }
    if preset_models(preset, requested) {
        caps.models.current_model_id = Some(requested.to_string());
        return Ok(());
    }
    Err(format!(
        "o harness não expõe troca dinâmica de modelo ('{requested}'); configure um preset com args/env para esse modelo"
    ))
}

async fn apply_mode(
    client: &AcpClient,
    session_id: &str,
    caps: &mut SessionCapabilities,
    requested: &str,
    preset: Option<&AcpPreset>,
    timeout: Duration,
) -> Result<(), String> {
    if let Some(option) = caps.config_option_for("mode").cloned() {
        validate_option_choice(&option, requested, "modo")?;
        if apply_config_option(client, session_id, caps, option, requested, timeout).await.is_ok() {
            caps.modes.current_mode_id = Some(requested.to_string());
            return Ok(());
        }
    }
    if !caps.modes.available_modes.is_empty() || caps.modes.current_mode_id.is_some() {
        validate_mode_list(caps, requested)?;
        match client
            .request("session/set_mode", json!({ "sessionId": session_id, "modeId": requested }), timeout)
            .await
        {
            Ok(result) => {
                merge_config_option_result(caps, &result);
                caps.modes.current_mode_id = Some(requested.to_string());
                return Ok(());
            }
            Err(error) if preset_modes(preset, requested) => {
                log::debug!("ACP set_mode falhou, usando preset para modo '{requested}': {error}");
                caps.modes.current_mode_id = Some(requested.to_string());
                return Ok(());
            }
            Err(error) => {
                return Err(format!("o harness recusou trocar para o modo '{requested}': {error}"));
            }
        }
    }
    if preset_modes(preset, requested) {
        caps.modes.current_mode_id = Some(requested.to_string());
        return Ok(());
    }
    Err(format!(
        "o harness não expõe troca dinâmica de modo ('{requested}'); configure um preset com args/env para esse modo"
    ))
}

pub async fn apply_selection(
    client: &AcpClient,
    session_id: &str,
    caps: &mut SessionCapabilities,
    model: Option<&str>,
    mode: Option<&str>,
    preset: Option<&AcpPreset>,
    timeout: Duration,
) -> Result<AppliedSelection, String> {
    let timeout = timeout.min(NEGOTIATION_TIMEOUT);
    if let Some(model) = model {
        apply_model(client, session_id, caps, model, preset, timeout).await?;
    }
    if let Some(mode) = mode {
        apply_mode(client, session_id, caps, mode, preset, timeout).await?;
    }
    let model = caps.current_model().or_else(|| model.map(str::to_string));
    let mode = caps.current_mode().or_else(|| mode.map(str::to_string));
    Ok(AppliedSelection { model, mode })
}

/// Troca direta de uma opção de config (comando `acp_session_set_config`).
pub async fn set_config_option_value(
    client: &AcpClient,
    session_id: &str,
    caps: &mut SessionCapabilities,
    config_id: &str,
    value: Value,
    timeout: Duration,
) -> Result<Value, String> {
    let result = client
        .request(
            "session/set_config_option",
            json!({ "sessionId": session_id, "configId": config_id, "value": value }),
            timeout.min(NEGOTIATION_TIMEOUT),
        )
        .await?;
    merge_config_option_result(caps, &result);
    Ok(result)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::acp::protocol::{parse_session_capabilities};

    fn caps_with_models() -> SessionCapabilities {
        parse_session_capabilities(&json!({
            "models": {"availableModels": [{"id": "sonnet"}, {"id": "opus"}]},
            "modes": {"availableModes": [{"id": "code"}, {"id": "plan"}]}
        }))
    }

    #[test]
    fn validates_requested_models_and_modes_against_announced_lists() {
        let caps = caps_with_models();
        assert!(validate_model_list(&caps, "opus").is_ok());
        assert!(validate_model_list(&caps, "haiku").unwrap_err().contains("disponíveis"));
        assert!(validate_mode_list(&caps, "plan").is_ok());
        assert!(validate_mode_list(&caps, "chat").unwrap_err().contains("disponíveis"));
    }

    #[test]
    fn option_choice_validation_accepts_string_and_number_values() {
        let option = ConfigOption {
            id: "model".into(),
            options: vec![
                super::super::protocol::ConfigOptionChoice { value: json!("a"), ..Default::default() },
                super::super::protocol::ConfigOptionChoice { value: json!(2), ..Default::default() },
            ],
            ..Default::default()
        };
        assert!(validate_option_choice(&option, "a", "modelo").is_ok());
        assert!(validate_option_choice(&option, "2", "modelo").is_ok());
        assert!(validate_option_choice(&option, "c", "modelo").is_err());
    }

    #[test]
    fn preset_hints_match_only_exactly() {
        let preset = AcpPreset { model: Some("opus".into()), mode: Some("plan".into()), ..Default::default() };
        assert!(preset_models(Some(&preset), "opus"));
        assert!(!preset_models(Some(&preset), "sonnet"));
        assert!(preset_modes(Some(&preset), "plan"));
        assert!(!preset_modes(None, "plan"));
    }
}
