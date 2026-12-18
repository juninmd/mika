//! Resolve a seleção efetiva de agente/preset/modelo/modo com precedência determinística:
//! argumento da chamada > sessão (quando houver) > override do projeto (cwd canônico) > padrão
//! global > padrão do agente > primeiro agente configurado. O preset selecionado fornece os
//! args/env extras do spawn e pode carregar dicas de modelo/modo.

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::{Deserialize, Serialize};

use super::process::{effective_timeout, validate_cwd};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset, Settings};

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CallSelection {
    pub agent: Option<String>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct ContextSelection {
    pub agent_id: Option<String>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
}

#[derive(Debug, Clone)]
pub struct ResolvedSelection {
    pub agent: AcpAgent,
    pub preset: Option<AcpPreset>,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub timeout: Duration,
}

fn non_empty(value: Option<&String>) -> Option<String> {
    value.map(|s| s.trim()).filter(|s| !s.is_empty()).map(str::to_string)
}

fn project_for<'a>(settings: &'a Settings, cwd: Option<&Path>) -> Option<&'a crate::modules::integrations::settings::AcpProjectOverride> {
    let cwd = cwd?;
    settings.acp_projects.iter().find(|project| {
        PathBuf::from(project.cwd.trim())
            .canonicalize_or_self()
            .is_some_and(|candidate| candidate == cwd)
    })
}

trait CanonicalOrSelf {
    fn canonicalize_or_self(self) -> Option<PathBuf>;
}

impl CanonicalOrSelf for PathBuf {
    fn canonicalize_or_self(self) -> Option<PathBuf> {
        std::fs::canonicalize(&self).ok()
    }
}

/// Resolve com um `cwd` já informado (caminho bruto é validado/canonizado aqui).
#[allow(dead_code)]
pub fn resolve_selection(
    settings: &Settings,
    cwd: Option<&str>,
    call: &CallSelection,
    context: &ContextSelection,
) -> Result<ResolvedSelection, String> {
    let canonical_cwd = match cwd.filter(|value| !value.trim().is_empty()) {
        Some(raw) => Some(validate_cwd(raw)?),
        None => None,
    };
    resolve_selection_inner(settings, canonical_cwd.as_deref(), call, context)
}

pub fn resolve_selection_inner(
    settings: &Settings,
    canonical_cwd: Option<&Path>,
    call: &CallSelection,
    context: &ContextSelection,
) -> Result<ResolvedSelection, String> {
    let project = project_for(settings, canonical_cwd);
    let agent_id = non_empty(call.agent.as_ref())
        .or_else(|| non_empty(context.agent_id.as_ref()))
        .or_else(|| project.and_then(|p| non_empty(p.agent_id.as_ref())))
        .or_else(|| non_empty(settings.acp_default_agent.as_ref()))
        .or_else(|| settings.acp_agents.first().map(|agent| agent.id.clone()))
        .ok_or("nenhum agente ACP configurado: adicione um em Configurações > Integrações")?;
    let agent = settings
        .acp_agents
        .iter()
        .find(|agent| agent.id == agent_id)
        .ok_or_else(|| format!("agente ACP '{agent_id}' não está configurado"))?
        .clone();

    let explicit_preset = non_empty(call.preset.as_ref())
        .or_else(|| non_empty(context.preset.as_ref()))
        .or_else(|| project.and_then(|p| non_empty(p.preset.as_ref())))
        .or_else(|| non_empty(agent.default_preset.as_ref()));
    let call_has_preset = non_empty(call.preset.as_ref()).is_some();
    let context_has_preset = !call_has_preset && non_empty(context.preset.as_ref()).is_some();
    let preset = match explicit_preset {
        Some(id) => Some(
            agent
                .presets
                .iter()
                .find(|preset| preset.id == id)
                .cloned()
                .ok_or_else(|| format!("preset '{id}' não existe no agente '{}'", agent.id))?,
        ),
        None => {
            let hinted = non_empty(call.model.as_ref())
                .or_else(|| non_empty(context.model.as_ref()))
                .or_else(|| project.and_then(|p| non_empty(p.model.as_ref())))
                .or_else(|| non_empty(agent.default_model.as_ref()));
            hinted.and_then(|model| agent.presets.iter().find(|preset| preset.model.as_deref() == Some(model.as_str())).cloned())
        }
    };
    let hint_model = |preset: &Option<AcpPreset>| preset.as_ref().and_then(|p| non_empty(p.model.as_ref()));
    let hint_mode = |preset: &Option<AcpPreset>| preset.as_ref().and_then(|p| non_empty(p.mode.as_ref()));

    let model = non_empty(call.model.as_ref())
        .or_else(|| if call_has_preset { hint_model(&preset) } else { None })
        .or_else(|| non_empty(context.model.as_ref()))
        .or_else(|| if context_has_preset { hint_model(&preset) } else { None })
        .or_else(|| project.and_then(|p| non_empty(p.model.as_ref())))
        .or_else(|| hint_model(&preset))
        .or_else(|| non_empty(agent.default_model.as_ref()));
    let mode = non_empty(call.mode.as_ref())
        .or_else(|| if call_has_preset { hint_mode(&preset) } else { None })
        .or_else(|| non_empty(context.mode.as_ref()))
        .or_else(|| if context_has_preset { hint_mode(&preset) } else { None })
        .or_else(|| project.and_then(|p| non_empty(p.mode.as_ref())))
        .or_else(|| hint_mode(&preset))
        .or_else(|| non_empty(agent.default_mode.as_ref()));

    let timeout = effective_timeout(&agent);
    Ok(ResolvedSelection { agent, preset, model, mode, timeout })
}

/// Forma curta devolvida ao LLM/UI: nunca finge troca que o harness não fez — os campos são os
/// efetivamente aplicados em `negotiate::apply_selection`.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct UsedSelection {
    pub agent_id: String,
    pub agent_name: String,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::integrations::settings::{AcpPreset, AcpProjectOverride};

    fn agent(id: &str) -> AcpAgent {
        AcpAgent {
            id: id.into(),
            name: format!("Agent {id}"),
            command: "mock".into(),
            default_model: Some("default-model".into()),
            default_mode: Some("default-mode".into()),
            presets: vec![AcpPreset {
                id: "fast".into(),
                name: "Fast".into(),
                model: Some("haiku".into()),
                mode: Some("plan".into()),
                args: vec!["--fast".into()],
                ..Default::default()
            }],
            ..Default::default()
        }
    }

    #[test]
    fn precedence_is_call_then_context_then_project_then_global_then_agent_defaults() {
        let cwd = std::env::temp_dir();
        let canonical = std::fs::canonicalize(&cwd).unwrap();
        let settings = Settings {
            acp_agents: vec![agent("a"), agent("b")],
            acp_default_agent: Some("b".into()),
            acp_projects: vec![AcpProjectOverride {
                cwd: canonical.to_string_lossy().to_string(),
                agent_id: Some("a".into()),
                preset: None,
                model: Some("project-model".into()),
                mode: Some("project-mode".into()),
            }],
            ..Default::default()
        };
        let resolved = resolve_selection_inner(&settings, Some(&canonical), &CallSelection::default(), &ContextSelection::default()).unwrap();
        assert_eq!(resolved.agent.id, "a", "projeto vence o default global");
        assert_eq!(resolved.model.as_deref(), Some("project-model"));
        assert_eq!(resolved.mode.as_deref(), Some("project-mode"));
        assert_eq!(resolved.preset, None);

        let call = CallSelection { agent: Some("b".into()), model: Some("call-model".into()), mode: None, preset: Some("fast".into()) };
        let resolved = resolve_selection_inner(&settings, Some(&canonical), &call, &ContextSelection::default()).unwrap();
        assert_eq!(resolved.agent.id, "b", "argumento da chamada vence");
        assert_eq!(resolved.model.as_deref(), Some("call-model"));
        assert_eq!(resolved.mode.as_deref(), Some("plan"), "modo vem da dica do preset");
        assert_eq!(resolved.preset.unwrap().id, "fast");

        let context = ContextSelection { model: Some("ctx-model".into()), ..Default::default() };
        let resolved = resolve_selection_inner(&settings, None, &CallSelection::default(), &context).unwrap();
        assert_eq!(resolved.agent.id, "b", "sem projeto/argumento cai no default global");
        assert_eq!(resolved.model.as_deref(), Some("ctx-model"));
    }

    #[test]
    fn preset_matching_model_is_auto_selected_and_invalid_ids_error() {
        let settings = Settings { acp_agents: vec![agent("a")], ..Default::default() };
        let call = CallSelection { model: Some("haiku".into()), ..Default::default() };
        let resolved = resolve_selection_inner(&settings, None, &call, &ContextSelection::default()).unwrap();
        assert_eq!(resolved.preset.unwrap().id, "fast");
        assert_eq!(resolved.model.as_deref(), Some("haiku"));
        assert_eq!(resolved.mode.as_deref(), Some("plan"));
        let bad = CallSelection { preset: Some("nope".into()), ..Default::default() };
        assert!(resolve_selection_inner(&settings, None, &bad, &ContextSelection::default()).unwrap_err().contains("nope"));
        assert!(resolve_selection_inner(&Settings::default(), None, &CallSelection::default(), &ContextSelection::default()).is_err());
    }
}
