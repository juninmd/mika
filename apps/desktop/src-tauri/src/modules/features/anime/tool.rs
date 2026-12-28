//! Tool `anime`.

use std::sync::Arc;

use async_trait::async_trait;
use chrono::{DateTime, Days, Local, NaiveTime, TimeZone};
use serde_json::{json, Value};

use super::feed::{self, Airing, Anime, FeedError, Found};
use crate::config::store::ConfigStore;
use crate::modules::browser;
use crate::modules::tools::{registry, ToolDefinition, ToolHandler};
use crate::modules::widgets::pictures;

const DESCRIPTION: &str = concat!(
    "Anime: when episodes air. Use it for every question about the next episode, its date or what airs on a day, instead of guessing. ",
    "action=about: one anime by `title` (next episode, score, where to watch). action=schedule: the most popular that air on `day`, 0 today, 1 tomorrow, up to 6; whether one anime airs is a question for about. ",
    "Times are the user's. A card shows up on the desktop by itself: answer in one or two sentences."
);
const LAST_DAY: u64 = 6;
const EPISODES_SHOWN: usize = 8;
const PLACES_SHOWN: usize = 4;

struct AnimeTool(Arc<ConfigStore>);

fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

fn failed(error: FeedError) -> Value {
    match error {
        FeedError::Offline(message) => fail("not_configured", message),
        FeedError::Unavailable(message) => fail("unavailable", message),
    }
}

#[async_trait]
impl ToolHandler for AnimeTool {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !browser::web_enabled(&self.0) {
            return Ok(fail("not_configured", "web access is off in Settings, Browser: the user has to turn it on"));
        }
        Ok(match args["action"].as_str() {
            Some("about") => self.about(args["title"].as_str().unwrap_or_default().trim()).await,
            Some("schedule") => self.schedule(args["day"].as_u64().unwrap_or(0)).await,
            _ => fail("invalid_args", "action must be about or schedule"),
        })
    }
}

impl AnimeTool {
    async fn about(&self, title: &str) -> Value {
        if title.is_empty() {
            return fail("invalid_args", "about needs `title`");
        }
        let Found { anime, announced, is_the_asked } = match feed::find(&self.0, title).await {
            Ok(Some(found)) => found,
            Ok(None) => return fail("not_found", format!("AniList has no anime called \"{title}\": try its name in English or in Japanese")),
            Err(error) => return failed(error),
        };
        let mut data = facts(&anime);
        data["announced"] = json!(announced);
        data["canRemind"] = json!(crate::modules::features::scheduler::feature::master_enabled(&self.0));
        if !is_the_asked {
            data["warning"] = json!(format!("no anime has that name: this is \"{}\". Say which one it is.", anime.title.text()));
        }
        if let Some(address) = &anime.cover_image.large {
            data["cover"] = json!(pictures::fetch(&self.0, address).await);
        }
        json!({ "success": true, "data": data })
    }

    async fn schedule(&self, day: u64) -> Value {
        if day > LAST_DAY {
            return fail("invalid_args", format!("the schedule goes from day 0 to {LAST_DAY}"));
        }
        let Some((from, to)) = bounds(&Local::now(), day) else { return fail("internal", "no such day") };
        match feed::airing(&self.0, from, to, EPISODES_SHOWN).await {
            Ok((found, total)) => json!({ "success": true, "data": listed(&found, total, from, day) }),
            Err(error) => failed(error),
        }
    }
}

/// From midnight to midnight where the owner is.
fn bounds<Tz: TimeZone>(now: &DateTime<Tz>, day: u64) -> Option<(DateTime<Tz>, DateTime<Tz>)> {
    let date = now.date_naive().checked_add_days(Days::new(day))?;
    let start = |date: chrono::NaiveDate| now.timezone().from_local_datetime(&date.and_time(NaiveTime::MIN)).earliest();
    // Where the clock jumps at midnight that hour does not exist, and the day starts one later.
    let start = |date: chrono::NaiveDate| start(date).or_else(|| now.timezone().from_local_datetime(&date.and_hms_opt(1, 0, 0)?).earliest());
    Some((start(date)?, start(date.succ_opt()?)?))
}

fn facts(anime: &Anime) -> Value {
    let next = anime.next_airing_episode.as_ref().and_then(|next| {
        let at = next.airs_at()?;
        Some(json!({ "episode": next.episode, "airsAt": at.format("%Y-%m-%dT%H:%M:%S").to_string(), "epochMs": at.timestamp_millis() }))
    });
    let watch: Vec<Value> = anime
        .external_links
        .iter()
        .filter(|link| link.kind.as_deref() == Some("STREAMING"))
        .filter_map(|link| Some(json!({ "title": link.site, "url": link.url.as_deref()? })))
        .take(PLACES_SHOWN)
        .collect();
    json!({
        "title": anime.title.text(),
        "status": anime.status,
        "episodes": anime.episodes,
        "score": anime.average_score,
        "year": anime.season_year,
        "next": next,
        "watch": watch,
        "page": anime.site_url,
        "origin": origin(),
        "source": "AniList",
    })
}

/// Said once for the names of the animes and of the places to watch.
fn origin() -> String {
    browser::label_untrusted_content("anilist", "every name here was written by the users of the site")
}

fn listed(found: &[Airing], total: usize, day: DateTime<Local>, asked: u64) -> Value {
    let episodes: Vec<Value> = found
        .iter()
        .filter_map(|one| Some(json!({ "title": one.title(), "episode": one.at.episode, "time": one.at.airs_at()?.format("%H:%M").to_string(), "page": one.page() })))
        .collect();
    json!({ "asked": asked, "date": day.format("%Y-%m-%d").to_string(), "shown": if total > episodes.len() { "only the most popular" } else { "all" }, "episodes": episodes, "totalThatDay": total, "origin": origin(), "source": "AniList" })
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "anime".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["about", "schedule"] },
                "title": { "type": "string" },
                "day": { "type": "integer", "minimum": 0, "maximum": LAST_DAY },
            },
            "required": ["action"],
        }),
        plugin_id: "core".into(),
        requires_window: false,
    }
}

pub(crate) fn register(store: Arc<ConfigStore>) {
    registry().register(definition(), Arc::new(AnimeTool(store)));
}

#[cfg(test)]
#[path = "tests.rs"]
mod tests;
