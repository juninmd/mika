//! `mika:plugin-rpc` of `mika.chronicles`: real conversations become branching story chapters.

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::chat;
use crate::modules::features::character::self_image::character_name;
use crate::modules::plugins::rpc::{registry, RpcHandler};
use crate::modules::privacy::passenger::is_passenger_mode;

use super::feature::{master_enabled, PLUGIN_ID};
use super::llm;
use super::model::{Chapter, Choice, MAX_SOURCE_MESSAGES};
use super::store::ChronicleStore;

#[derive(Clone, Copy)]
enum Method {
    List,
    Create,
    Choose,
    Speak,
}

const METHODS: [(&str, Method); 4] = [
    ("chronicles_list", Method::List),
    ("chronicles_create", Method::Create),
    ("chronicles_choose", Method::Choose),
    ("chronicles_speak", Method::Speak),
];

struct ChroniclesRpc {
    method: Method,
    store: &'static ChronicleStore,
    config: Arc<ConfigStore>,
    chat_db: PathBuf,
}

pub(super) fn register(store: &'static ChronicleStore, config: Arc<ConfigStore>, chat_db: PathBuf) {
    for (name, method) in METHODS {
        registry().register(
            PLUGIN_ID,
            name,
            Arc::new(ChroniclesRpc { method, store, config: Arc::clone(&config), chat_db: chat_db.clone() }),
        );
    }
}

#[async_trait]
impl RpcHandler for ChroniclesRpc {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let result = answer(self.method, self.store, &self.config, &self.chat_db, &args).await;
        Ok(match result {
            Ok(data) => json!({ "success": true, "data": data }),
            Err(error) => json!({ "success": false, "error": error }),
        })
    }
}

fn gate(config: &ConfigStore) -> Result<(), &'static str> {
    if !master_enabled(config) {
        return Err("disabled");
    }
    if is_passenger_mode(config) {
        return Err("passenger_mode");
    }
    if config.get("memory.enabled").and_then(|value| value.as_bool()) == Some(false) {
        return Err("memory_disabled");
    }
    Ok(())
}

async fn answer(
    method: Method,
    store: &ChronicleStore,
    config: &ConfigStore,
    chat_db: &PathBuf,
    args: &Value,
) -> Result<Value, String> {
    gate(config)?;
    if !store.readable() {
        return Err("unreadable_file".into());
    }
    match method {
        Method::List => Ok(json!({ "chapters": store.list(), "character": character_name(config) })),
        Method::Create => create(store, config, chat_db, args).await,
        Method::Choose => choose(store, config, chat_db, args).await,
        Method::Speak => speak(store, args).await,
    }
}

async fn create(store: &ChronicleStore, config: &ConfigStore, chat_db: &PathBuf, args: &Value) -> Result<Value, String> {
    let session_id = args["sessionId"]
        .as_str()
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .ok_or("missing_session")?;
    let source_title = chat::session_title(chat_db, session_id).ok_or("missing_session")?;
    let messages = chat::recent_messages_for_session(chat_db, session_id, MAX_SOURCE_MESSAGES).map_err(|_| "missing_session".to_string())?;
    let conversation = llm::conversation_text(&messages);
    if conversation.trim().is_empty() {
        return Err("empty_session".into());
    }
    let draft = llm::write_chapter(config, &conversation, "", "").await.map_err(str::to_string)?;
    let chapter = Chapter::new(draft, session_id, &source_title, None, chrono::Utc::now().timestamp_millis());
    let chapter = store.append(chapter)?;
    Ok(json!({ "chapter": chapter }))
}

async fn choose(store: &ChronicleStore, config: &ConfigStore, chat_db: &PathBuf, args: &Value) -> Result<Value, String> {
    let chapter_id = args["chapterId"].as_str().map(str::trim).filter(|id| !id.is_empty()).ok_or("not_found")?;
    let parent = store.get(chapter_id).ok_or("not_found")?;
    if parent.chosen_choice_id.is_some() {
        return Err("already_chosen".into());
    }
    let choice = resolve_choice(&parent, args).ok_or("invalid_choice")?;
    let messages = chat::recent_messages_for_session(chat_db, &parent.source_session_id, MAX_SOURCE_MESSAGES)
        .map_err(|_| "missing_session".to_string())?;
    let conversation = llm::conversation_text(&messages);
    let previous = llm::previous_context(&parent.title, &parent.scene);
    let draft = llm::write_chapter(config, &conversation, &previous, &choice.text).await.map_err(str::to_string)?;
    let child = Chapter::new(draft, &parent.source_session_id, &parent.source_title, Some(parent.id.clone()), chrono::Utc::now().timestamp_millis());
    let (_, child) = store.record_choice_and_append(&parent.id, &choice.id, child)?;
    Ok(json!({ "chapter": child, "parent": store.get(&parent.id) }))
}

fn resolve_choice(chapter: &Chapter, args: &Value) -> Option<Choice> {
    if let Some(index) = args["choice"].as_u64() {
        return chapter.choices.get(index as usize).cloned();
    }
    if let Some(index) = args["choiceIndex"].as_u64() {
        return chapter.choices.get(index as usize).cloned();
    }
    let wanted = args["choice"].as_str()?.trim();
    chapter
        .choices
        .iter()
        .find(|choice| choice.id == wanted || choice.text.eq_ignore_ascii_case(wanted))
        .cloned()
}

async fn speak(store: &ChronicleStore, args: &Value) -> Result<Value, String> {
    let chapter_id = args["chapterId"].as_str().map(str::trim).filter(|id| !id.is_empty()).ok_or("not_found")?;
    let chapter = store.get(chapter_id).ok_or("not_found")?;
    let result = crate::modules::tools::registry().execute("speak", json!({ "text": chapter.scene })).await;
    map_speak_result(result)
}

fn map_speak_result(result: Result<Value, String>) -> Result<Value, String> {
    match result {
        Ok(value) if value["success"] == json!(true) => Ok(json!({ "spoken": true })),
        _ => Err("tts_unavailable".into()),
    }
}

#[cfg(test)]
#[path = "rpc_tests.rs"]
mod tests;
