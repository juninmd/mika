//! Skill aprendida com correções: quando o usuário corrige COMO a Mika faz um tipo de tarefa, uma
//! revisão no modelo de fundo propõe uma skill (nova ou atualização de uma local). Nada é gravado
//! sem o clique do usuário: a proposta fica pendente ([`pending`]) e a tela de Skills pergunta.
//!
//! Filtro barato antes do modelo: só uma mensagem do usuário com cara de correção ou preferência
//! ([`looks_like_correction`]) dispara a revisão, para não gastar um pedido por turno.

use std::collections::HashMap;
use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};

use super::parse;
use crate::config::store::ConfigStore;
use crate::modules::chat::ChatMessage;
use crate::modules::chat::prompt_suggestion;
use crate::modules::brain::turn;
use crate::protocol::WindowType;

/// Espelhado em `DESKTOP_EVENT_CHANNELS.SkillSuggestion`.
pub const SUGGESTION_EVENT: &str = "mika:event:skills:suggestion";
const RECENT_MESSAGES: usize = 10;
const MAX_INSTRUCTIONS_CHARS: usize = 8_000;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Suggestion {
    pub name: String,
    pub description: String,
    pub instructions: String,
    pub update: bool,
}

static PENDING: Mutex<Option<Suggestion>> = Mutex::new(None);

pub fn enabled(store: &ConfigStore) -> bool {
    store.get("llm.skillLearning").and_then(|v| v.as_bool()).unwrap_or(true)
}

pub fn pending() -> Option<Suggestion> {
    PENDING.lock().unwrap_or_else(|e| e.into_inner()).clone()
}

pub fn dismiss() {
    *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = None;
}

const CUES: &[&str] = &[
    "não é assim", "nao e assim", "não faz", "nao faz", "errado", "na verdade", "prefiro", "da próxima vez", "da proxima vez",
    "sempre que", "nunca ", "em vez de", "ao invés", "faz assim", "faça assim", "wrong", "actually", "instead", "next time",
    "always ", "never ", "i prefer", "don't do", "do it like",
];

pub(crate) fn looks_like_correction(message: &str) -> bool {
    let lower = message.to_lowercase();
    CUES.iter().any(|cue| lower.contains(cue))
}

/// Interpreta a resposta do modelo. Nome inválido, corpo vazio ou com segredo: sem proposta.
pub(crate) fn parse_suggestion(text: &str) -> Option<Suggestion> {
    let raw = text.get(text.find('{')?..=text.rfind('}')?)?;
    let value: Value = serde_json::from_str(raw).ok()?;
    let skill = value.get("skill").filter(|s| s.is_object())?;
    let field = |key: &str| skill[key].as_str().map(str::trim).unwrap_or_default().to_string();
    let (name, description, instructions) = (field("name"), field("description"), field("instructions"));
    let sizes_ok = !description.is_empty()
        && description.chars().count() <= parse::MAX_DESCRIPTION_CHARS
        && !instructions.is_empty()
        && instructions.chars().count() <= MAX_INSTRUCTIONS_CHARS;
    let secret_free = [&description, &instructions].iter().all(|t| crate::modules::memory::redact::redact_secrets(t) == **t);
    let single_line = !description.contains('\n');
    (parse::valid_name(&name) && sizes_ok && secret_free && single_line).then(|| Suggestion {
        name,
        description,
        instructions,
        update: skill["update"].as_bool().unwrap_or(false),
    })
}

/// `SKILL.md` no formato que [`parse::parse`] aceita.
pub(crate) fn render(suggestion: &Suggestion) -> String {
    format!("---\nname: {}\ndescription: {}\n---\n\n{}\n", suggestion.name, suggestion.description, suggestion.instructions)
}

/// Grava a proposta pendente em `<root>/<nome>/SKILL.md`. Uma pasta existente só é sobrescrita
/// quando a proposta é uma atualização daquela skill.
pub fn save_pending(root: &Path) -> Result<Value, String> {
    let suggestion = pending().ok_or("no skill suggestion is pending")?;
    let dir = root.join(&suggestion.name);
    if dir.exists() && !suggestion.update {
        return Err(format!("a skill named '{}' already exists", suggestion.name));
    }
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let text = render(&suggestion);
    parse::parse(&suggestion.name, &text)?;
    std::fs::write(dir.join("SKILL.md"), text).map_err(|e| e.to_string())?;
    dismiss();
    Ok(json!({ "ok": true, "name": suggestion.name }))
}

fn notify(app: &AppHandle, suggestion: &Suggestion) {
    for label in app.webview_windows().keys().cloned().collect::<Vec<_>>() {
        if WindowType::from_label(&label) != WindowType::PluginView {
            let _ = app.emit_to(label.as_str(), SUGGESTION_EVENT, json!({ "suggestion": suggestion }));
        }
    }
}

/// Depois de um turno: se a última fala do usuário parece correção, revisa e guarda a proposta.
pub fn consider(app: AppHandle, store: std::sync::Arc<ConfigStore>, messages: Vec<ChatMessage>) {
    let last_user = messages.iter().rev().find(|m| m.role == "user").map(|m| m.content.as_str()).unwrap_or("");
    if !enabled(&store) || !looks_like_correction(last_user) {
        return;
    }
    tauri::async_runtime::spawn(async move {
        let names: Vec<String> = super::list_all().await.into_iter().filter(|e| e.error.is_none()).map(|e| format!("- {}: {}", e.id, e.description)).collect();
        let vars = HashMap::from([("skills".to_string(), if names.is_empty() { "(none)".into() } else { names.join("\n") })]);
        let Ok(system) = crate::modules::chat::load_prompt_no_handle("brain", "skill-review", &vars) else {
            return log::warn!("revisão de skill sem prompt");
        };
        let (_handle, signal) = turn::TurnAbortHandle::new();
        let reply = match turn::run_turn_llm_raw(&store, Some(&system), &prompt_suggestion::transcript(&messages, RECENT_MESSAGES), signal, &turn::NullObserver).await {
            Ok(result) => result.text,
            Err(error) => return log::info!("revisão de skill indisponível: {error}"),
        };
        if let Some(suggestion) = parse_suggestion(&reply) {
            *PENDING.lock().unwrap_or_else(|e| e.into_inner()) = Some(suggestion.clone());
            notify(&app, &suggestion);
            let locale = crate::config::locale::app_locale(&store);
            let source = crate::modules::settings::t("settings.skills.title", &locale);
            let message = format!("{}: {}", crate::modules::settings::t("settings.skills.suggestion.new", &locale), suggestion.name);
            crate::events::bus().publish(crate::events::EventKey::Notification, json!({ "type": "info", "source": source, "message": message }));
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_corrections_and_preferences_wake_the_review() {
        assert!(looks_like_correction("Não é assim, da próxima vez usa pnpm"));
        assert!(looks_like_correction("Actually, I prefer short answers"));
        assert!(!looks_like_correction("qual o horário do jogo hoje?"));
    }

    #[test]
    fn a_well_formed_suggestion_is_accepted_and_renders_a_loadable_skill() {
        let reply = r#"ok {"skill": {"name": "git-commits", "description": "Commit messages the way the user wants", "instructions": "- Use conventional prefixes", "update": false}}"#;
        let suggestion = parse_suggestion(reply).expect("suggestion");
        assert_eq!(suggestion.name, "git-commits");
        let skill = parse::parse("git-commits", &render(&suggestion)).expect("SKILL.md must parse");
        assert_eq!(skill.body, "- Use conventional prefixes");
    }

    /// The name becomes a folder and the text goes to every future prompt: anything unsafe is dropped.
    #[test]
    fn unsafe_or_empty_suggestions_are_dropped() {
        assert_eq!(parse_suggestion(r#"{"skill": null}"#), None);
        assert_eq!(parse_suggestion(r#"{"skill": {"name": "../x", "description": "d", "instructions": "i"}}"#), None);
        assert_eq!(parse_suggestion(r#"{"skill": {"name": "ok", "description": "", "instructions": "i"}}"#), None);
        // Fake key built at runtime so credential scanners don't flag the test itself.
        let fake_key = ["sk", "ant", "api03", "abcdefghijklmnopqrstuvwxyz0123456789"].join("-");
        let leaked = format!(r#"{{"skill": {{"name": "ok", "description": "d", "instructions": "token {fake_key}"}}}}"#);
        assert_eq!(parse_suggestion(&leaked), None);
    }

    #[test]
    fn saving_needs_a_pending_suggestion_and_never_overwrites_a_new_name_collision() {
        let root = std::env::temp_dir().join(format!("mika-skill-learn-{}", std::process::id()));
        dismiss();
        assert!(save_pending(&root).is_err());
        let suggestion = Suggestion { name: "tea".into(), description: "how to brew".into(), instructions: "boil".into(), update: false };
        *PENDING.lock().unwrap() = Some(suggestion.clone());
        assert!(save_pending(&root).is_ok());
        assert!(pending().is_none());
        *PENDING.lock().unwrap() = Some(suggestion);
        let collision = save_pending(&root);
        let _ = std::fs::remove_dir_all(&root);
        assert!(collision.is_err());
    }

    #[test]
    fn suggestion_event_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("SkillSuggestion: '{SUGGESTION_EVENT}'")));
    }
}
