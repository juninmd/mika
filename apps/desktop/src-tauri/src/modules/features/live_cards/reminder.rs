//! "Me lembra em 20 minutos": the time left, and when it is up the buttons to be done with it or put it off.

use chrono::{DateTime, Local, TimeZone};
use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::{Change, Translate};
use crate::modules::widgets::own::{OwnCard, Press, Stays};

const SNOOZE_MINUTES: u64 = 10;
/// A countdown worth keeping in sight until it ends. One for tonight only confirms, and leaves.
const KEPT_UP_TO_MS: i64 = 60 * 60_000;
const SECONDS_ON_SCREEN: u64 = 30;
/// How late the end may be told. After it nobody will: the reminders were turned off.
const GRACE_SECONDS: u64 = 120;
const PREFIX: &str = "reminder:";

pub(super) fn react(change: &Value, t: Translate) -> Option<Change> {
    if change["phase"] == "cleared" {
        return Some(Change::CloseAll(PREFIX));
    }
    let id = change["id"].as_str()?;
    match change["phase"].as_str()? {
        "scheduled" => countdown(id, change, Local::now(), t).map(Change::Show),
        "due" => Some(Change::Show(due(id, change["subject"].as_str()?, t))),
        "cancelled" => Some(Change::Close(card_id(id))),
        _ => None,
    }
}

fn card_id(id: &str) -> String {
    format!("{PREFIX}{id}")
}

fn countdown(id: &str, reminder: &Value, now: DateTime<Local>, t: Translate) -> Option<OwnCard> {
    let due = Local.timestamp_millis_opt(reminder["dueAt"].as_i64()?).earliest()?;
    let hour = t(if reminder["recurrence"] == "daily" { "widgets.reminder.daily" } else { "widgets.reminder.at" }).replace("{{time}}", &due.format("%H:%M").to_string());
    // The hour alone reads as today's.
    let is_near = reminder["recurrence"] == "daily" || due.date_naive() == now.date_naive();
    let at = if is_near { json!(hour) } else { super::draw::moment(&due) };
    let components = Rows::titled(reminder["subject"].as_str()?)
        .row("left", json!({ "component": "Countdown", "until": due.format("%Y-%m-%dT%H:%M:%S").to_string() }))
        .caption("at", &at)
        .buttons(&[Button::new("cancel", t("widgets.reminder.cancel"))])
        .done();
    let left = due.timestamp_millis() - now.timestamp_millis();
    let stays = if left > KEPT_UP_TO_MS { Stays::For(SECONDS_ON_SCREEN) } else { Stays::UntilNews(left.max(0) as u64 / 1000 + GRACE_SECONDS) };
    let cancel = Press::Run { tool: "reminder", args: json!({ "action": "cancel", "id": id }) };
    Some(OwnCard { id: card_id(id), components, data: json!({}), stays, presses: vec![("cancel", cancel)] })
}

fn due(id: &str, subject: &str, t: Translate) -> OwnCard {
    let components = Rows::default()
        .caption("now", &t("widgets.reminder.now"))
        .text("subject", &format!("### {}", super::draw::plain(subject)))
        .buttons(&[Button::new("done", t("widgets.reminder.done")), Button::new("snooze", t("widgets.reminder.snooze"))])
        .done();
    let snooze = Press::Run { tool: "reminder", args: json!({ "action": "schedule", "subject": subject, "amount": SNOOZE_MINUTES, "unit": "minutes" }) };
    OwnCard { id: card_id(id), components, data: json!({}), stays: Stays::UntilClosed, presses: vec![("done", Press::Close), ("snooze", snooze)] }
}
