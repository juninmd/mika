//! `mika:plugin-rpc` of `mika.topic-notes`, for the settings screen. A refusal the screen explains comes back
//! as `{ success: false, error: <code> }`; the renderer owns the words.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::features::character::self_image::character_name;
use crate::modules::plugins::rpc::{registry, RpcHandler};

use super::context::chosen;
use super::feature::PLUGIN_ID;
use super::model::NoteDraft;
use super::store::NoteStore;

#[derive(Clone, Copy)]
enum Method {
    List,
    Save,
    Delete,
    Match,
    Import,
}

const METHODS: [(&str, Method); 5] = [
    ("topic_notes_list", Method::List),
    ("topic_notes_save", Method::Save),
    ("topic_notes_delete", Method::Delete),
    ("topic_notes_match", Method::Match),
    ("topic_notes_import", Method::Import),
];

struct NotesRpc {
    method: Method,
    notes: &'static NoteStore,
    config: Arc<ConfigStore>,
}

pub(super) fn register(notes: &'static NoteStore, config: Arc<ConfigStore>) {
    for (name, method) in METHODS {
        registry().register(PLUGIN_ID, name, Arc::new(NotesRpc { method, notes, config: Arc::clone(&config) }));
    }
}

#[async_trait]
impl RpcHandler for NotesRpc {
    async fn call(&self, args: Value) -> Result<Value, String> {
        Ok(match answer(self.method, self.notes, &self.config, &args) {
            Ok(data) => json!({ "success": true, "data": data }),
            Err(error) => json!({ "success": false, "error": error }),
        })
    }
}

fn answer(method: Method, notes: &NoteStore, config: &ConfigStore, args: &Value) -> Result<Value, String> {
    let now = chrono::Utc::now().timestamp_millis();
    match method {
        Method::List => Ok(json!({ "notes": notes.list(), "character": character_name(config) })),
        Method::Save => Ok(json!(notes.save(parse(&args["note"])?, now)?)),
        Method::Delete => notes.delete(args["id"].as_str().unwrap_or_default()).map(|()| Value::Null),
        Method::Match => {
            let all = notes.list();
            let ids: Vec<&str> = chosen(&all, config, args["text"].as_str().unwrap_or_default(), &[]).into_iter().map(|note| note.id.as_str()).collect();
            Ok(json!({ "ids": ids }))
        }
        Method::Import => {
            let character = args["character"].as_str().map(str::trim).filter(|name| !name.is_empty()).ok_or("missing_character")?;
            let drafts: Vec<NoteDraft> = parse(&args["notes"])?;
            Ok(json!(notes.import(character, drafts, now)?))
        }
    }
}

fn parse<T: serde::de::DeserializeOwned>(value: &Value) -> Result<T, String> {
    serde_json::from_value(value.clone()).map_err(|_| "bad_request".into())
}
