//! Os cinco eventos da 1.1.0 sobre os plugins ligados: monta a entrada, roda todos os handlers com a MESMA
//! entrada e combina as respostas. Falha de um hook nunca vira decisão nem derruba a conversa; ela fica
//! registrada em [`Engine::failures`] para a tela de plugins.

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::sync::Mutex;
use std::time::Duration;

use futures::StreamExt;
use serde::Serialize;
use serde_json::{json, Map, Value};

use super::hooks_config::{Event, Handler, Hooks};
use super::paths::Roots;
use super::runner;

const PARALLEL_HOOKS: usize = 8;

/// Um plugin ligado, já carregado.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Active {
    pub name: String,
    pub title: String,
    pub roots: Roots,
    pub hooks: Hooks,
}

/// Resposta de um hook que passou no schema de saída do evento.
#[derive(Debug, Clone, PartialEq, Eq)]
enum Answer {
    Context(String),
    Allow,
    Deny(String),
    Continue(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Failure {
    pub event: &'static str,
    pub error: String,
    pub at: String,
}

/// O que a Mika faz com o pedido do usuário depois de `UserPromptSubmit`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Submission {
    Proceed(Vec<String>),
    Denied(String),
}

#[derive(Default)]
struct Session {
    id: String,
    started: bool,
    contexts: Vec<String>,
}

pub struct Engine {
    plugins: Vec<Active>,
    /// Preso durante `SessionStart`: ele roda uma vez só, mesmo com dois pedidos juntos.
    session: tokio::sync::Mutex<Session>,
    failures: Mutex<BTreeMap<String, Failure>>,
    limit: Duration,
}

/// Schemas de saída da spec, que são fechados: qualquer campo a mais invalida a resposta.
fn answer(event: Event, output: &Value) -> Result<Answer, String> {
    let fields = output.as_object().ok_or("a saída não é um objeto JSON")?;
    let filled = |key: &str| fields.get(key).and_then(Value::as_str).filter(|text| !text.is_empty()).map(str::to_string);
    let decision = fields.get("decision").and_then(Value::as_str);
    let parsed = match (event, decision, fields.len()) {
        (Event::SessionStart | Event::UserPromptSubmit | Event::PostToolUse, None, 1) => filled("additional_context").map(Answer::Context),
        (Event::PreToolUse, Some("allow"), 1) => Some(Answer::Allow),
        (Event::UserPromptSubmit | Event::PreToolUse, Some("deny"), 2) => filled("reason").map(Answer::Deny),
        (Event::Stop, Some("continue"), 2) => filled("reason").map(Answer::Continue),
        _ => None,
    };
    parsed.ok_or_else(|| format!("a resposta não segue o formato de {}", event.name()))
}

fn agent_cwd() -> PathBuf {
    let usable = |dir: Option<PathBuf>| dir.filter(|dir| dir.is_absolute());
    usable(std::env::current_dir().ok()).or_else(|| usable(std::env::home_dir())).unwrap_or_else(std::env::temp_dir)
}

impl Engine {
    pub fn new(plugins: Vec<Active>) -> Self {
        Self::with_limit(plugins, runner::TIMEOUT)
    }

    fn with_limit(plugins: Vec<Active>, limit: Duration) -> Self {
        let session = Session { id: uuid::Uuid::new_v4().to_string(), ..Session::default() };
        Self { plugins, session: tokio::sync::Mutex::new(session), failures: Mutex::default(), limit }
    }

    pub fn failures(&self) -> BTreeMap<String, Failure> {
        self.failures.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    /// `true` quando algum plugin ligado escuta `event`: sem isso o turno nem monta a entrada.
    pub fn listens(&self, event: Event) -> bool {
        self.plugins.iter().any(|plugin| plugin.hooks.contains_key(&event))
    }

    fn note_failure(&self, plugin: &Active, event: Event, error: String) {
        log::warn!("agent-plugins: hook falhou (plugin={}, evento={}): {error}", plugin.name, event.name());
        let failure = Failure { event: event.name(), error, at: chrono::Utc::now().to_rfc3339() };
        self.failures.lock().unwrap_or_else(|e| e.into_inner()).insert(plugin.name.clone(), failure);
    }

    async fn call(&self, plugin: &Active, handler: &Handler, event: Event, input: &[u8]) -> Option<(String, Answer)> {
        let result = runner::run(handler, &plugin.roots, input, self.limit).await;
        match result.and_then(|output| output.map(|output| answer(event, &output)).transpose()) {
            Ok(answer) => answer.map(|answer| (plugin.title.clone(), answer)),
            Err(error) => {
                self.note_failure(plugin, event, error);
                None
            }
        }
    }

    async fn dispatch(&self, session_id: &str, event: Event, extra: Map<String, Value>) -> Vec<(String, Answer)> {
        let mut input = json!({ "hook_event_name": event.name(), "session_id": session_id, "cwd": agent_cwd() });
        if let Some(fields) = input.as_object_mut() {
            fields.extend(extra);
        }
        let bytes = input.to_string().into_bytes();
        let calls: Vec<_> = self
            .plugins
            .iter()
            .flat_map(|plugin| plugin.hooks.get(&event).into_iter().flatten().map(move |handler| (plugin, handler)))
            .map(|(plugin, handler)| self.call(plugin, handler, event, &bytes))
            .collect();
        futures::stream::iter(calls).buffered(PARALLEL_HOOKS).filter_map(|answer| async move { answer }).collect().await
    }

    async fn session_id(&self) -> String {
        self.session.lock().await.id.clone()
    }

    /// `SessionStart` (na primeira vez) e `UserPromptSubmit`. O contexto da sessão vale até ela acabar.
    pub async fn submit(&self, prompt: &str) -> Submission {
        let (id, mut contexts) = {
            let mut session = self.session.lock().await;
            if !session.started {
                session.contexts = contexts(self.dispatch(&session.id, Event::SessionStart, Map::new()).await);
                session.started = true;
            }
            (session.id.clone(), session.contexts.clone())
        };
        let answers = self.dispatch(&id, Event::UserPromptSubmit, fields(json!({ "prompt": prompt }))).await;
        if let Some(reason) = denial(&answers) {
            return Submission::Denied(reason);
        }
        contexts.extend(self::contexts(answers));
        Submission::Proceed(contexts)
    }

    /// `Some(motivo)` = a tool não roda. Um `allow` não dispensa a aprovação da Mika: perguntar ao usuário é
    /// política do cliente, e a spec proíbe que o `allow` passe por cima dela.
    pub async fn before_tool(&self, call: &Map<String, Value>) -> Option<String> {
        denial(&self.dispatch(&self.session_id().await, Event::PreToolUse, call.clone()).await)
    }

    pub async fn after_tool(&self, call: Map<String, Value>) -> Vec<String> {
        contexts(self.dispatch(&self.session_id().await, Event::PostToolUse, call).await)
    }

    /// Motivos para a Mika continuar trabalhando depois de uma resposta pronta; vazio = pode parar.
    pub async fn stop(&self, continuing: bool) -> Vec<String> {
        let answers = self.dispatch(&self.session_id().await, Event::Stop, fields(json!({ "continuation_active": continuing }))).await;
        answers.into_iter().filter_map(|(title, answer)| if let Answer::Continue(reason) = answer { Some(attributed(&title, &reason)) } else { None }).collect()
    }
}

fn fields(value: Value) -> Map<String, Value> {
    if let Value::Object(map) = value { map } else { Map::new() }
}

fn attributed(title: &str, text: &str) -> String {
    format!("{title}: {text}")
}

fn contexts(answers: Vec<(String, Answer)>) -> Vec<String> {
    answers.into_iter().filter_map(|(title, answer)| if let Answer::Context(text) = answer { Some(attributed(&title, &text)) } else { None }).collect()
}

/// Um `deny` vence qualquer `allow`; com vários, o usuário e o modelo recebem todos os motivos.
fn denial(answers: &[(String, Answer)]) -> Option<String> {
    let reasons: Vec<String> = answers.iter().filter_map(|(title, answer)| if let Answer::Deny(reason) = answer { Some(attributed(title, reason)) } else { None }).collect();
    (!reasons.is_empty()).then(|| reasons.join("\n"))
}

#[cfg(test)]
#[path = "engine_tests.rs"]
mod tests;
