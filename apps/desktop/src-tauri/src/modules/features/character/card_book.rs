//! The `character_book` of a card (V2 and V3) as topic notes.

use serde_json::{json, Value};

use crate::modules::features::topic_notes::{usable_key, NoteDraft, MAX_CONTENT, MAX_KEYS, MAX_NOTES};

use super::card_macros::Names;

#[derive(Default)]
pub(super) struct Book {
    pub notes: Vec<NoteDraft>,
    /// Entries that could never come up: no text, or no keyword that works.
    pub skipped: usize,
    /// Some text went over the limit of a note.
    pub cut: bool,
}

pub(super) fn read(card: &Value, names: &Names) -> Book {
    let mut entries: Vec<&Value> = card["character_book"]["entries"].as_array().into_iter().flatten().collect();
    // The order of the list breaks ties for the budget: what the author would drop first goes last.
    entries.sort_by_key(|entry| std::cmp::Reverse(entry["priority"].as_i64().unwrap_or(0)));
    let mut book = Book::default();
    for entry in entries {
        let note = if book.notes.len() < MAX_NOTES { note(entry, names) } else { None };
        match note {
            Some(note) => {
                book.cut |= note.content.chars().count() > MAX_CONTENT;
                book.notes.push(note);
            }
            None => book.skipped += 1,
        }
    }
    book
}

fn note(entry: &Value, names: &Names) -> Option<NoteDraft> {
    let is_regex = entry["use_regex"] == json!(true);
    let words = |field: &str| keywords(&entry[field], is_regex, names);
    let (keys, always) = (words("keys"), entry["constant"] == json!(true));
    let content = names.fill(&without_decorators(entry["content"].as_str().unwrap_or_default()));
    let content = content.trim();
    if content.is_empty() || (keys.is_empty() && !always) {
        return None;
    }
    let also_keys = if entry["selective"] == json!(true) { words("secondary_keys") } else { Vec::new() };
    let title = [&entry["name"], &entry["comment"]].into_iter().filter_map(Value::as_str).map(|t| names.fill(t)).find(|t| !t.trim().is_empty());
    Some(NoteDraft {
        id: None,
        title: title.or_else(|| keys.first().cloned()).unwrap_or_else(|| content.chars().take(40).collect()),
        keys,
        also_keys,
        content: content.to_string(),
        always,
        enabled: Some(entry["enabled"] != json!(false)),
        character: None,
    })
}

fn keywords(list: &Value, is_regex: bool, names: &Names) -> Vec<String> {
    let as_pattern = |key: String| if is_regex && !key.starts_with('/') { format!("/{key}/") } else { key };
    let keys = list.as_array().into_iter().flatten().filter_map(Value::as_str);
    keys.map(|key| names.fill(key).trim().to_string()).filter(|key| !key.is_empty()).map(as_pattern).filter(|key| usable_key(key)).take(MAX_KEYS).collect()
}

/// V3 puts settings for other apps in the first lines of the text (`@@depth 4`).
fn without_decorators(content: &str) -> String {
    content.lines().skip_while(|line| line.trim_start().starts_with("@@") || line.trim().is_empty()).collect::<Vec<_>>().join("\n")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn read_entries(entries: Value) -> Book {
        read(&json!({ "character_book": { "entries": entries } }), &Names::of_card("Áurea", Some("Bia".into())))
    }

    #[test]
    fn an_entry_becomes_a_note_with_the_names_filled() {
        let book = read_entries(json!([
            { "keys": ["reino", " ", "{{char}}"], "content": "@@depth 4\n{{char}} fugiu do reino com {{user}}.", "enabled": false, "comment": "Fuga", "insertion_order": 1 },
            { "keys": ["espada"], "secondary_keys": ["gelo"], "selective": true, "content": "Fria.", "enabled": true, "priority": 10 },
            { "keys": [], "constant": true, "content": "Sempre com fome.", "enabled": true },
        ]));
        let [sword, escape, hungry] = &book.notes[..] else { panic!("{} notes", book.notes.len()) };
        assert_eq!((sword.title.as_str(), sword.also_keys.clone()), ("espada", vec!["gelo".to_string()]));
        assert_eq!((escape.title.as_str(), escape.content.as_str(), escape.enabled), ("Fuga", "Áurea fugiu do reino com Bia.", Some(false)));
        assert_eq!(escape.keys, ["reino", "Áurea"]);
        assert!(hungry.always && hungry.title == "Sempre com fome.");
        assert_eq!((book.skipped, book.cut), (0, false));
    }

    #[test]
    fn what_could_never_come_up_is_counted_not_hidden() {
        let book = read_entries(json!([
            { "keys": ["vazio"], "content": "  " },
            { "keys": [], "content": "sem palavra" },
            { "keys": ["(?=x)"], "use_regex": true, "content": "padrão que não roda" },
            { "keys": ["fase \\d+"], "use_regex": true, "content": "a".repeat(MAX_CONTENT + 1) },
        ]));
        assert_eq!((book.notes.len(), book.skipped, book.cut), (1, 3, true));
        assert_eq!(book.notes[0].keys, ["/fase \\d+/"]);
    }

    #[test]
    fn a_card_without_a_book_brings_no_notes() {
        assert!(read(&json!({ "name": "Ana" }), &Names::of_card("Ana", None)).notes.is_empty());
    }
}
