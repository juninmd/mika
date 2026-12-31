//! The narrative writer: real conversation excerpt + chosen branch -> strict JSON chapter.

use std::collections::HashMap;

use serde_json::Value;

use crate::config::store::ConfigStore;
use crate::modules::brain::turn::{self, NullObserver, TurnAbortHandle};
use crate::modules::chat::{load_prompt_no_handle, ChatMessage};
use crate::modules::features::character::self_image::character_name;
use crate::modules::memory::redact::redact_secrets;

use super::model::{Draft, MAX_CHOICE, MAX_CHOICES, MAX_SCENE, MAX_SOURCE_CHARS, MAX_TITLE};

/// Strict envelope parser: plain JSON, fenced JSON or JSON wrapped in a little prose; the caps hold
/// whichever shape the model sends. Anything else is an error, never canned prose.
pub(crate) fn parse_chapter(raw: &str) -> Result<Draft, &'static str> {
    let value = extract_json(raw)?;
    let object = value.as_object().ok_or("invalid_output")?;
    let title = clean_line(object.get("title").and_then(Value::as_str).ok_or("invalid_title")?, MAX_TITLE);
    if title.is_empty() {
        return Err("invalid_title");
    }
    let scene = clean_scene(object.get("scene").and_then(Value::as_str).ok_or("invalid_scene")?, MAX_SCENE);
    if scene.is_empty() {
        return Err("invalid_scene");
    }
    let items = object.get("choices").and_then(Value::as_array).ok_or("invalid_choices")?;
    let mut choices: Vec<String> = Vec::new();
    for item in items {
        let text = clean_line(item.as_str().unwrap_or_default(), MAX_CHOICE);
        if !text.is_empty() && !choices.iter().any(|known| known.eq_ignore_ascii_case(&text)) {
            choices.push(text);
        }
        if choices.len() == MAX_CHOICES {
            break;
        }
    }
    if choices.is_empty() {
        return Err("invalid_choices");
    }
    Ok(Draft { title, scene, choices })
}

fn extract_json(raw: &str) -> Result<Value, &'static str> {
    let trimmed = raw.trim().trim_start_matches('\u{feff}').trim();
    if let Ok(value) = serde_json::from_str::<Value>(trimmed) {
        return Ok(value);
    }
    if let Some(inner) = fenced(trimmed) {
        if let Ok(value) = serde_json::from_str::<Value>(inner.trim()) {
            return Ok(value);
        }
    }
    let start = trimmed.find('{').ok_or("invalid_output")?;
    let end = trimmed.rfind('}').ok_or("invalid_output")?;
    if end <= start {
        return Err("invalid_output");
    }
    serde_json::from_str::<Value>(&trimmed[start..=end]).map_err(|_| "invalid_output")
}

fn fenced(text: &str) -> Option<&str> {
    let open = text.find("```")?;
    let after_open = &text[open + 3..];
    let body_start = after_open.find('\n').map(|index| index + 1).unwrap_or(0);
    let body = &after_open[body_start..];
    let close = body.find("```")?;
    Some(&body[..close])
}

fn clean_scene(raw: &str, max: usize) -> String {
    let kept: String = raw.chars().filter(|c| *c == '\n' || !c.is_control()).collect();
    let mut lines: Vec<String> = Vec::new();
    for line in kept.lines() {
        let line = line.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.is_empty() {
            if lines.last().is_some_and(|last| !last.is_empty()) {
                lines.push(String::new());
            }
        } else {
            lines.push(line);
        }
    }
    while lines.last().is_some_and(|last| last.is_empty()) {
        lines.pop();
    }
    lines.join("\n").chars().take(max).collect::<String>().trim_end().to_string()
}

fn clean_line(raw: &str, max: usize) -> String {
    let joined = raw.split_whitespace().collect::<Vec<_>>().join(" ");
    joined.chars().filter(|c| !c.is_control()).take(max).collect::<String>().trim().to_string()
}

/// Bounded dialogue for the prompt: last messages, chronological, with a hard character ceiling.
pub(crate) fn conversation_text(messages: &[ChatMessage]) -> String {
    let mut out = String::new();
    for message in messages {
        let text = clean_line(&message.content, MAX_SOURCE_CHARS);
        if text.is_empty() {
            continue;
        }
        let who = match message.role.as_str() {
            "user" => "User",
            "assistant" => "Mika",
            _ => continue,
        };
        let line = format!("{who}: {text}");
        let separator = if out.is_empty() { 0 } else { 1 };
        let used = out.chars().count();
        let room = MAX_SOURCE_CHARS.saturating_sub(used + separator);
        if room == 0 {
            break;
        }
        if !out.is_empty() {
            out.push('\n');
        }
        out.extend(line.chars().take(room));
        if room < line.chars().count() {
            break;
        }
    }
    out
}

pub(crate) fn previous_context(title: &str, scene: &str) -> String {
    format!("### {title}\n{}", clean_scene(scene, MAX_SCENE))
}

fn prompt_vars(character: String, language: String, conversation: String, previous: String, choice: String) -> HashMap<String, String> {
    HashMap::from([
        ("characterName".to_string(), character),
        ("language".to_string(), language),
        ("conversationText".to_string(), conversation),
        ("previousChapter".to_string(), previous),
        ("choiceText".to_string(), choice),
    ])
}

/// Calls the same background LLM path as every other one-shot task; never invents prose on failure.
pub(crate) async fn write_chapter(
    config: &ConfigStore,
    conversation: &str,
    previous: &str,
    choice: &str,
) -> Result<Draft, &'static str> {
    let vars = prompt_vars(
        character_name(config),
        crate::config::locale::app_language(config),
        conversation.to_string(),
        previous.to_string(),
        choice.to_string(),
    );
    let prompt = load_prompt_no_handle("chronicles", "chapter", &vars).map_err(|_| "llm_unavailable")?;
    let (_handle, signal) = TurnAbortHandle::new();
    let result = turn::run_turn_llm_raw(config, None, &prompt, signal, &NullObserver).await.map_err(|_| "llm_unavailable")?;
    let draft = parse_chapter(&result.text)?;
    Ok(Draft {
        title: redact_secrets(&draft.title),
        scene: redact_secrets(&draft.scene),
        choices: draft.choices.iter().map(|choice| redact_secrets(choice)).collect(),
    })
}

#[cfg(test)]
#[path = "llm_tests.rs"]
mod tests;
