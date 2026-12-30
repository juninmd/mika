//! Tool `topic_note`: "anota na ficha do Elden Ring que…". Removing a note stays with the user, on the screen.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::memory::redact::redact_secrets;
use crate::modules::tools::{registry, ToolDefinition, ToolHandler};

use super::feature::{master_enabled, PLUGIN_ID};
use super::matcher::{pick, Topic};
use super::model::{Note, NoteDraft};
use super::store::NoteStore;

const DESCRIPTION: &str = concat!(
    "Notes by topic: details about a game, a project, a person's story or an inside joke that come back by themselves when the topic does. ",
    "action=save when the user asks you to write something down about a topic: `title`, `content` and `keywords` they would really say. A note with that title grows; `rewrite` true replaces its text. ",
    "action=find: read the notes about `query`, or all titles without it. For a date or an alarm use `reminder`. Only the user deletes notes, in Settings > Notes."
);
const FOUND_LIMIT: usize = 5;
const TITLES_LIMIT: usize = 60;

struct TopicNoteTool {
    notes: &'static NoteStore,
    config: Arc<ConfigStore>,
}

pub(super) fn register(notes: &'static NoteStore, config: Arc<ConfigStore>) {
    registry().register(definition(), Arc::new(TopicNoteTool { notes, config }));
}

#[async_trait]
impl ToolHandler for TopicNoteTool {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !master_enabled(&self.config) {
            return Ok(refusal("denied", "Topic notes are off (Settings > Notes). Nothing was done."));
        }
        Ok(match args["action"].as_str() {
            Some("save") => save(self.notes, crate::modules::memory::recording_allowed_cached(), &args),
            Some("find") => find(&self.notes.list(), args["query"].as_str().unwrap_or_default()),
            _ => refusal("invalid_args", "action must be save or find."),
        })
    }
}

fn refusal(code: &str, message: &str) -> Value {
    json!({ "success": false, "error": message, "errorCode": code })
}

fn save(notes: &NoteStore, recording_allowed: bool, args: &Value) -> Value {
    if !recording_allowed {
        return refusal("denied", "Memory recording is off, so nothing was written down.");
    }
    let field = |name: &str| args[name].as_str().unwrap_or_default().to_string();
    let title = field("title");
    let mut keys: Vec<String> = args["keywords"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_string).collect();
    // The title is what the topic is called: it brings the note even when the model names other words.
    keys.push(title.clone());
    let draft = NoteDraft { title, keys, content: redact_secrets(&field("content")), ..Default::default() };
    match notes.jot(draft, args["rewrite"] == json!(true), chrono::Utc::now().timestamp_millis()) {
        Ok(note) => json!({ "success": true, "data": { "title": note.title, "keywords": note.keys, "content": note.content } }),
        Err(code) => refusal(if code.starts_with("missing") || code == "bad_key" { "invalid_args" } else { "unavailable" }, explain(&code)),
    }
}

fn explain(code: &str) -> &'static str {
    match code {
        "missing_title" => "`title` is missing.",
        "missing_content" => "`content` is missing.",
        "note_full" => "This note is full. Save under another title, or shorten it with `rewrite`.",
        "too_many" => "There is no room for more notes; the user can delete some in Settings > Notes.",
        _ => "The note was not saved.",
    }
}

fn find(notes: &[Note], query: &str) -> Value {
    if query.trim().is_empty() {
        let titles: Vec<&str> = notes.iter().take(TITLES_LIMIT).map(|note| note.title.as_str()).collect();
        return json!({ "success": true, "data": { "titles": titles, "total": notes.len() } });
    }
    let topic = Topic::new(query, &[]);
    // Asked for by name: the switch, the owner and the second condition do not hide it.
    let open: Vec<Note> = notes
        .iter()
        .map(|note| {
            let mut keys = note.keys.clone();
            keys.push(note.title.clone());
            Note { keys, also_keys: Vec::new(), always: false, enabled: true, character: None, ..note.clone() }
        })
        .collect();
    let found: Vec<Value> = pick(&open, &topic, "").into_iter().take(FOUND_LIMIT).map(|note| json!({ "title": note.title, "content": note.content })).collect();
    json!({ "success": true, "data": { "notes": found } })
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "topic_note".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["save", "find"] },
                "title": { "type": "string", "maxLength": 80, "description": "The topic: the name of the game, the project, the joke." },
                "content": { "type": "string", "maxLength": 3000, "description": "What to remember, in plain sentences." },
                "keywords": { "type": "array", "items": { "type": "string" }, "maxItems": 12, "description": "Words or names that show the topic came up." },
                "rewrite": { "type": "boolean", "default": false },
                "query": { "type": "string" },
            },
            "required": ["action"],
        }),
        plugin_id: PLUGIN_ID.into(),
        requires_window: false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn store() -> (NoteStore, std::path::PathBuf) {
        let dir = std::env::temp_dir().join(format!("mika-topic-note-tool-{}", uuid::Uuid::new_v4()));
        (NoteStore::open(&dir.join("notes.json")).unwrap(), dir)
    }

    #[test]
    fn topic_note_writes_down_and_finds_by_what_the_user_calls_it() {
        assert_eq!(definition().name, "topic_note");
        let (notes, dir) = store();
        let args = json!({ "action": "save", "title": "Loja", "content": "Deploy só na sexta. token=abc123", "keywords": ["checkout"] });
        assert_eq!(save(&notes, false, &args)["errorCode"], "denied");
        assert!(notes.list().is_empty());

        assert_eq!(save(&notes, true, &args)["success"], true);
        assert!(!notes.list()[0].content.contains("abc123"), "a secret is not kept in a note");
        for query in ["como anda a loja?", "erro no checkout"] {
            assert_eq!(find(&notes.list(), query)["data"]["notes"][0]["title"], "Loja", "{query}");
        }
        assert_eq!(find(&notes.list(), "padaria")["data"]["notes"], json!([]));
        assert_eq!(find(&notes.list(), "")["data"]["titles"], json!(["Loja"]));
        assert_eq!(save(&notes, true, &json!({ "title": "Loja" }))["errorCode"], "invalid_args");
        let _ = std::fs::remove_dir_all(dir);
    }
}
