//! Tool `day_briefing`: "bom dia". What the day has, from the tools that know each part: reminders, weather and
//! the quotes the owner follows. A calendar lives in a connector, so its events come in as an argument. The
//! card is drawn by `live_cards` from what this answers.

use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Local, TimeZone};
use serde_json::{json, Value};

use crate::modules::tools::{registry, ToolDefinition, ToolHandler};

const DESCRIPTION: &str = concat!(
    "The user's day at a glance: reminders, weather and followed quotes. Call it when they say good morning or ask how their day looks. ",
    "If a calendar tool is connected, read today's events with it first and pass them in `agenda`. ",
    "A card with everything shows up on the desktop by itself: greet them and tell only what matters, in two or three sentences."
);
const MAX_EVENTS: usize = 12;
const MAX_TITLE: usize = 80;

struct DayBriefing;

async fn ask(tool: &str, args: Value) -> Option<Value> {
    match registry().execute(tool, args).await {
        Ok(result) if result["success"] == json!(true) => Some(result["data"].clone()),
        Ok(result) => {
            log::info!("day_briefing: without {tool}: {}", result["error"]);
            None
        }
        Err(error) => {
            log::warn!("day_briefing: without {tool}: {error}");
            None
        }
    }
}

#[async_trait]
impl ToolHandler for DayBriefing {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let (reminders, weather, quotes) = futures::join!(ask("reminder", json!({ "action": "list" })), ask("weather", json!({})), ask("market_quote", json!({ "follow": "list" })));
        let now = Local::now();
        let mut agenda = events(&args["agenda"]);
        agenda.extend(due_today(&reminders.unwrap_or_default()["reminders"], now));
        agenda.sort_by_key(|event| event["time"].as_str().unwrap_or_default().to_string());
        let quotes = quotes.unwrap_or_default()["quotes"].clone();
        Ok(json!({ "success": true, "data": { "date": now.format("%Y-%m-%d").to_string(), "time": now.format("%H:%M").to_string(), "agenda": agenda, "weather": weather, "quotes": quotes } }))
    }
}

/// What the model read in a calendar. An event without a time is the whole day, and comes first.
fn events(agenda: &Value) -> Vec<Value> {
    let clock = |time: &str| chrono::NaiveTime::parse_from_str(time.trim(), "%H:%M").map(|time| time.format("%H:%M").to_string()).unwrap_or_default();
    let event = |event: &Value| {
        let title: String = event["title"].as_str()?.trim().chars().take(MAX_TITLE).collect();
        (!title.is_empty()).then(|| json!({ "time": clock(event["time"].as_str().unwrap_or_default()), "title": title, "kind": "event" }))
    };
    agenda.as_array().into_iter().flatten().filter_map(event).take(MAX_EVENTS).collect()
}

fn due_today(reminders: &Value, now: DateTime<Local>) -> Vec<Value> {
    let entry = |reminder: &Value| {
        let due = Local.timestamp_millis_opt(reminder["dueAt"].as_i64()?).earliest()?;
        let today = due.date_naive() == now.date_naive();
        today.then(|| json!({ "time": due.format("%H:%M").to_string(), "title": reminder["subject"], "kind": "reminder" }))
    };
    reminders.as_array().into_iter().flatten().filter_map(entry).take(MAX_EVENTS).collect()
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "day_briefing".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "agenda": {
                    "type": "array",
                    "description": "Today's calendar events.",
                    "items": { "type": "object", "properties": { "time": { "type": "string", "description": "HH:MM, or leave out for the whole day" }, "title": { "type": "string" } }, "required": ["title"] },
                },
            },
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(crate) fn register() {
    registry().register(definition(), Arc::new(DayBriefing));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_reminders_of_today_are_part_of_the_day() {
        let now = Local.with_ymd_and_hms(2026, 12, 28, 8, 0, 0).unwrap();
        let at = |hours: i64| (now + chrono::Duration::hours(hours)).timestamp_millis();
        let due = due_today(&json!([{ "subject": "hoje", "dueAt": at(2) }, { "subject": "amanhã", "dueAt": at(26) }]), now);
        assert_eq!(due, [json!({ "time": "10:00", "title": "hoje", "kind": "reminder" })]);
    }

    #[test]
    fn an_event_whose_time_does_not_read_is_kept_without_one() {
        let events = events(&json!([{ "time": "9:30", "title": "Dentista" }, { "time": "o dia todo", "title": "Feriado" }, { "time": "10:00" }]));
        assert_eq!(events, [json!({ "time": "09:30", "title": "Dentista", "kind": "event" }), json!({ "time": "", "title": "Feriado", "kind": "event" })]);
    }

    #[test]
    fn the_first_words_say_when_to_load_it() {
        let start: String = DESCRIPTION.chars().take(90).collect();
        assert!(start.contains("day") && start.contains("reminders") && start.contains("weather"), "{start}");
    }
}
