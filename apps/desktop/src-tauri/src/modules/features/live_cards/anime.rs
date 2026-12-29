//! "Quando sai o próximo episódio?": how long is left, where to watch and a click to be reminded.

use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Press, Stays};

const SECONDS_ON_SCREEN: u64 = 90;
const MAX_TITLE_CHARS: usize = 120;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let title = data["title"].as_str().filter(|title| !title.is_empty())?;
    let mut item = json!({ "component": "ItemCard", "name": title, "kind": kind(data, t) });
    if data["cover"].is_string() {
        item["image"] = data["cover"].clone();
    }
    let mut rows = Rows::default().row("anime", item);
    let next = &data["next"];
    if let (Some(at), Some(episode)) = (next["airsAt"].as_str(), next["episode"].as_u64()) {
        rows = rows
            .row("left", json!({ "component": "Countdown", "until": at, "label": of_episode(t, "widgets.anime.next", title, episode) }))
            .caption("when", &moment(next["epochMs"].as_i64()?)?);
    }
    if let Some(announced) = data["announced"].as_str() {
        rows = rows.text("announced", &t("widgets.anime.announced").replace("{{title}}", announced));
    }
    let watch = data["watch"].as_array().into_iter().flatten().filter_map(super::search::source);
    rows = watch.enumerate().fold(rows, |rows, (index, place)| rows.row(&format!("watch{index}"), place));
    rows = signed(rows, data, t)?;
    let remind = reminder(next, title, t).filter(|_| data["canRemind"] == true);
    if remind.is_some() {
        rows = rows.buttons(&[Button::new("remind", t("widgets.anime.remind"))]);
    }
    Some(OwnCard { id: "anime".into(), components: rows.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: remind.into_iter().collect() })
}

/// What airs on a day, each a click away from its page.
pub(super) fn schedule(data: &Value, t: Translate) -> Option<OwnCard> {
    let episodes = data["episodes"].as_array().filter(|list| !list.is_empty())?;
    let title = match data["asked"].as_u64() {
        Some(0) => t("widgets.anime.today"),
        Some(1) => t("widgets.anime.tomorrow"),
        _ => t("widgets.anime.thatDay"),
    };
    let rows = episodes.iter().enumerate().fold(Rows::titled(&title), |rows, (index, one)| {
        let subtitle = t("widgets.anime.episode").replace("{{episode}}", &one["episode"].to_string());
        let mut row = json!({ "component": "ListItem", "title": one["title"], "subtitle": subtitle, "detail": one["time"] });
        if let Some(page) = one["page"].as_str().filter(|page| page.starts_with("https://")) {
            row["action"] = json!({ "functionCall": { "@call": "openUrl", "args": { "url": page } } });
        }
        rows.row(&format!("episode{index}"), row)
    });
    let total = data["totalThatDay"].as_u64().filter(|total| *total > episodes.len() as u64);
    let rows = match total {
        Some(total) => rows.caption("shown", &t("widgets.anime.mostPopular").replace("{{count}}", &episodes.len().to_string()).replace("{{total}}", &total.to_string())),
        None => rows,
    };
    Some(OwnCard { id: "anime-day".into(), components: signed(rows, data, t)?.done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}

fn signed(rows: Rows, data: &Value, t: Translate) -> Option<Rows> {
    Some(rows.caption("source", &t("widgets.source").replace("{{source}}", data["source"].as_str()?)))
}

fn kind(data: &Value, t: Translate) -> String {
    let status = data["status"].as_str().map(|status| match status {
        "RELEASING" => "widgets.anime.releasing",
        "NOT_YET_RELEASED" => "widgets.anime.soon",
        "HIATUS" => "widgets.anime.hiatus",
        "CANCELLED" => "widgets.anime.cancelled",
        _ => "widgets.anime.finished",
    });
    let year = data["year"].as_u64().map(|year| year.to_string());
    let score = data["score"].as_u64().map(|score| format!("★ {score}%"));
    let episodes = data["episodes"].as_u64().map(|count| t("widgets.anime.episodes").replace("{{count}}", &count.to_string()));
    [status.map(t), year, episodes, score].into_iter().flatten().collect::<Vec<_>>().join(" · ")
}

fn of_episode(t: Translate, key: &str, title: &str, episode: u64) -> String {
    t(key).replace("{{episode}}", &episode.to_string()).replace("{{title}}", title)
}

fn moment(epoch_ms: i64) -> Option<Value> {
    Some(super::draw::moment(&chrono::DateTime::from_timestamp_millis(epoch_ms)?.with_timezone(&chrono::Local)))
}

fn reminder(next: &Value, title: &str, t: Translate) -> Option<(&'static str, Press)> {
    let due = next["epochMs"].as_i64().filter(|at| *at > chrono::Utc::now().timestamp_millis())?;
    // Mika reads the reminder aloud later: a name, never a text.
    let title: String = crate::modules::browser::clean_text(title).chars().take(MAX_TITLE_CHARS).collect();
    let subject = of_episode(t, "widgets.anime.reminder", &title, next["episode"].as_u64()?);
    Some(("remind", Press::Run { tool: "reminder", args: json!({ "action": "schedule", "subject": subject, "dueAt": due }) }))
}
