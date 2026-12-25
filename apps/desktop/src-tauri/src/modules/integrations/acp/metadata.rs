//! Metadados persistentes das sessões ACP (`<app_data>/acp-sessions.json`) e resumo de histórico
//! para `acp_session_list`. O arquivo guarda só metadados — nunca o texto completo do harness nem
//! credenciais; sessões vivas sobrepõem o registro em memória por `id`.

use std::path::Path;

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use super::protocol::{parse_config_options, ConfigOption, SessionCapabilities, SessionModeState, SessionModelState};

pub const SESSIONS_FILE: &str = "acp-sessions.json";

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpHistorySummary {
    pub event_count: u64,
    pub message_chars: u64,
    pub last_update_kind: Option<String>,
    pub last_tool_call_title: Option<String>,
    pub plan_steps: u64,
    pub last_report_preview: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcpSessionMetadata {
    pub id: String,
    pub acp_session_id: String,
    pub agent_id: String,
    pub agent_name: String,
    pub cwd: String,
    /// Nome da conversa: o que o usuário escolheu, senão o que o agente deu, senão o primeiro pedido.
    pub title: Option<String>,
    /// O usuário escolheu o nome; o agente não troca mais.
    pub renamed: bool,
    pub model: Option<String>,
    pub mode: Option<String>,
    pub preset: Option<String>,
    pub status: String,
    pub created_at: u64,
    pub updated_at: u64,
    /// `agentCapabilities` anunciadas no `initialize`.
    pub capabilities: Value,
    pub models: SessionModelState,
    pub modes: SessionModeState,
    pub config_options: Vec<ConfigOption>,
    pub history_summary: AcpHistorySummary,
    pub resumable: bool,
    /// Tarefa do `delegate_code` em curso: o agente sai quando ela termina.
    pub background: bool,
}

impl AcpSessionMetadata {
    /// Quanto a sessão durou até a última atualização; rodando, até agora.
    pub fn elapsed_seconds(&self) -> u64 {
        let end = if self.status == "running" { super::emit::now_ms() } else { self.updated_at };
        end.saturating_sub(self.created_at) / 1000
    }

    /// O agente também troca de modo e de modelo sozinho, como ao sair do planejamento. Devolve se
    /// algo mudou.
    pub fn follow_agent(&mut self, update: &Value) -> bool {
        match update["sessionUpdate"].as_str() {
            Some("current_mode_update") => self.set_current(None, update["currentModeId"].as_str().map(str::to_string)),
            Some("config_option_update") => {
                let config_options = parse_config_options(&update["configOptions"]);
                if config_options.is_empty() {
                    return false;
                }
                self.config_options = config_options.clone();
                let options = SessionCapabilities { config_options, ..Default::default() };
                self.set_current(options.current_model(), options.current_mode())
            }
            _ => false,
        }
    }

    fn set_current(&mut self, model: Option<String>, mode: Option<String>) -> bool {
        let changed = model.is_some() || mode.is_some();
        if model.is_some() {
            self.models.current_model_id = model.clone();
            self.model = model;
        }
        if mode.is_some() {
            self.modes.current_mode_id = mode.clone();
            self.mode = mode;
        }
        changed
    }
}

const MAX_TITLE_CHARS: usize = 80;

fn title_line(text: &str) -> Option<String> {
    let line = text.lines().map(str::trim).find(|line| !line.is_empty())?;
    Some(line.chars().take(MAX_TITLE_CHARS).collect())
}

impl AcpSessionMetadata {
    /// Primeiro pedido da conversa; não substitui um nome que já existe.
    pub fn name_after_request(&mut self, text: &str) {
        if self.title.is_none() {
            self.title = title_line(text);
        }
    }

    pub fn name_by_agent(&mut self, title: &str) {
        if !self.renamed {
            self.title = title_line(title).or_else(|| self.title.take());
        }
    }

    /// Um nome vazio devolve a escolha para o agente e o próximo pedido.
    pub fn rename(&mut self, title: &str) {
        self.title = title_line(title);
        self.renamed = self.title.is_some();
    }
}

pub fn load_sessions(dir: &Path) -> Vec<AcpSessionMetadata> {
    let Some(text) = std::fs::read_to_string(dir.join(SESSIONS_FILE)).ok() else { return Vec::new() };
    let doc: Value = serde_json::from_str(&text).unwrap_or(Value::Null);
    let list = doc
        .get("sessions")
        .and_then(Value::as_array)
        .cloned()
        .or_else(|| doc.as_array().cloned())
        .unwrap_or_default();
    list.into_iter().filter_map(|item| serde_json::from_value::<AcpSessionMetadata>(item).ok()).collect()
}

pub fn save_sessions(dir: &Path, sessions: &[AcpSessionMetadata]) -> Result<(), String> {
    let doc = json!({ "version": 1, "sessions": sessions });
    crate::modules::mcp::editor::write_atomic_named(dir, SESSIONS_FILE, &doc)
}

/// Combina o disco com os metadados vivos/overlay por `id`, preservando sessões antigas fechadas.
pub fn merge_sessions(persisted: Vec<AcpSessionMetadata>, live: Vec<AcpSessionMetadata>) -> Vec<AcpSessionMetadata> {
    let mut out = persisted;
    for metadata in live {
        match out.iter_mut().find(|existing| existing.id == metadata.id) {
            Some(existing) => *existing = metadata,
            None => out.push(metadata),
        }
    }
    out.sort_by_key(|a| std::cmp::Reverse(a.updated_at));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_name_chosen_by_the_user_wins_until_it_is_cleared() {
        let mut meta = AcpSessionMetadata::default();
        meta.name_after_request("\n  Corrija o frete  \ncom testes");
        assert_eq!(meta.title.as_deref(), Some("Corrija o frete"));
        meta.name_after_request("outro pedido");
        meta.name_by_agent("  ");
        assert_eq!(meta.title.as_deref(), Some("Corrija o frete"));
        meta.name_by_agent("Frete grátis");
        assert_eq!(meta.title.as_deref(), Some("Frete grátis"));

        meta.rename(&"é".repeat(200));
        assert_eq!(meta.title.as_ref().unwrap().chars().count(), MAX_TITLE_CHARS);
        meta.name_by_agent("Nome do agente");
        assert!(meta.title.as_ref().unwrap().starts_with('é'));
        meta.rename("");
        assert_eq!((meta.title.clone(), meta.renamed), (None, false));
        meta.name_by_agent("Nome do agente");
        assert_eq!(meta.title.as_deref(), Some("Nome do agente"));
    }

    #[test]
    fn sessions_round_trip_and_merge_by_id() {
        let dir = std::env::temp_dir().join(format!("mika-acp-store-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let mut old = AcpSessionMetadata {
            id: "s1".into(),
            acp_session_id: "acp1".into(),
            agent_id: "claude".into(),
            status: "closed".into(),
            updated_at: 10,
            ..Default::default()
        };
        save_sessions(&dir, &[old.clone()]).unwrap();
        let loaded = load_sessions(&dir);
        assert_eq!(loaded, vec![old.clone()]);
        old.status = "ready".into();
        old.updated_at = 20;
        let second = AcpSessionMetadata { id: "s2".into(), updated_at: 30, ..Default::default() };
        let merged = merge_sessions(loaded, vec![old.clone(), second]);
        assert_eq!(merged.len(), 2);
        assert_eq!(merged[0].id, "s2");
        assert_eq!(merged[1].status, "ready");
        let raw = std::fs::read_to_string(dir.join(SESSIONS_FILE)).unwrap();
        assert!(raw.contains("\"sessions\""));
        let _ = std::fs::remove_dir_all(&dir);
    }
}
