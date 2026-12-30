//! Which tool calls only read. Two consumers: [`super::effect_guard`] (a failed read is not "the action
//! you asked for failed") and [`super::tool_step`] (reads can run at the same time).
//!
//! The read is what is declared, never the effect: a new action, or a missing one, counts as an effect
//! until someone proves it only reads.

use serde_json::Value;

const READ_ACTIONS: [(&str, &[&str]); 19] = [
    ("web", &["search", "fetch"]),
    ("reminder", &["list"]),
    ("topic_note", &["find"]),
    ("routine", &["list", "history"]),
    ("memory_console", &["snapshot", "search_episodic", "facts"]),
    ("person_catalog", &["get", "search", "list", "relationships", "path"]),
    ("user_profile", &["get", "query"]),
    ("habits", &["get"]),
    ("needs", &["get"]),
    ("mood", &["get"]),
    ("desktop", &["window", "process"]),
    ("computer", &["find"]),
    ("steam", &["library", "achievements", "store", "news"]),
    ("anime", &["about", "schedule"]),
    ("game_knowledge", &["ask", "map", "pictures", "free", "records", "get_location_guide"]),
    ("game_session", &["today", "stats", "playtime", "streak", "events"]),
    ("skill", &["list", "read"]),
    ("unit_converter", &["convert", "list"]),
    ("calculator", &["evaluate"]),
];

pub(super) fn is_read(name: &str, action: Option<&str>) -> bool {
    READ_ACTIONS.iter().any(|(tool, reads)| *tool == name && action.is_some_and(|action| reads.contains(&action)))
}

/// Whether this call can run beside other reads. Not the ones that ask the user (`steam library` opens a
/// game with `mode: open`), nor `computer find`: it looks at the window in front, and two at once would
/// compete for the accessibility tree.
pub(super) fn runs_beside_others(name: &str, args: &Value) -> bool {
    let registry = crate::modules::tools::registry();
    name != "computer" && is_read(name, args.get("action").and_then(Value::as_str)) && !registry.must_finish_once_started(name, args)
}
