//! Once a day, while the user is away, the background model reads the facts about them and says which ones repeat
//! another or have expired. `memory/social/tidy.rs` takes them off the list; the Memória screen shows what left
//! and brings it back. The word rules of `add_fact` cannot tell that "tem prova na sexta" is over.

use std::collections::HashSet;
use std::sync::{Arc, OnceLock};
use std::time::Duration;

use chrono::{Local, TimeZone};
use serde::Deserialize;
use serde_json::json;
use tauri::AppHandle;

use super::super::{response_json::extract_json_object, turn};
use crate::config::store::ConfigStore;
use crate::modules::chat::load_prompt_no_handle;
use crate::modules::memory::social::types::{LearnedFact, TidyReason};
use crate::modules::memory::social::{Leaving, SocialMemoryService};

const ENABLED: &str = "memory.tidyEnabled";
const LAST: &str = "memory.tidiedAt";
const DAY_MS: i64 = 24 * 3_600_000;
const CHECK_EVERY: Duration = Duration::from_secs(15 * 60);
const AWAY_SECS: u64 = 5 * 60;
/// A model that is offline or out of quota is not asked again every 15 minutes.
const WAIT_AFTER_ERROR: Duration = Duration::from_secs(2 * 3_600);
/// With fewer facts than this there is nothing to tidy.
const MIN_FACTS: usize = 8;
const MAX_FACTS: i64 = 150;
/// A model that wants to throw out more than one in four did not understand the job.
const MAX_SHARE: usize = 4;

static RUNNER: OnceLock<(AppHandle, Arc<ConfigStore>)> = OnceLock::new();
static ONE_AT_A_TIME: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

#[derive(Deserialize)]
struct Pick {
    fact: usize,
    why: TidyReason,
    #[serde(default)]
    keep: Option<usize>,
}

/// Numbered from 1, with the day each was learned: "sexta" means nothing without it.
fn numbered(facts: &[LearnedFact]) -> String {
    let day = |at: i64| Local.timestamp_millis_opt(at).single().map(|at| at.format("%Y-%m-%d").to_string()).unwrap_or_default();
    let line = |(i, fact): (usize, &LearnedFact)| format!("{}. [{}] {}", i + 1, day(fact.updated_at), fact.fact.replace('\n', " "));
    facts.iter().enumerate().map(line).collect::<Vec<_>>().join("\n")
}

/// The facts to take off the list, or `Err` when the answer cannot be trusted as a whole.
fn chosen(facts: &[LearnedFact], reply: &str) -> Result<Vec<Leaving>, String> {
    let doc: serde_json::Value = serde_json::from_str(extract_json_object(reply).ok_or("no JSON in the answer")?).map_err(|error| error.to_string())?;
    let picks = doc["leave"].as_array().ok_or("no list in the answer")?.iter().filter_map(|pick| serde_json::from_value::<Pick>(pick.clone()).ok());
    let at = |number: usize| number.checked_sub(1).and_then(|i| facts.get(i));
    let mut seen = HashSet::new();
    let leaving: Vec<Leaving> = picks
        .filter_map(|pick| {
            let fact = at(pick.fact).filter(|fact| !fact.kept)?;
            let keep = pick.keep.and_then(at).filter(|other| other.id != fact.id).map(|other| other.id.clone());
            let makes_sense = pick.why == TidyReason::Outdated || keep.is_some();
            (makes_sense && seen.insert(fact.id.clone())).then(|| Leaving { id: fact.id.clone(), why: pick.why, keep: keep.filter(|_| pick.why == TidyReason::Repeated) })
        })
        .collect();
    if leaving.len() > (facts.len() / MAX_SHARE).max(1) {
        return Err(format!("{} of {} facts would leave", leaving.len(), facts.len()));
    }
    // "3 repeats 5" and "5 repeats 3" would lose both.
    Ok(leaving.iter().filter(|left| left.keep.as_ref().is_none_or(|keep| !seen.contains(keep))).cloned().collect())
}

fn is_due(now: i64, last: i64, newest_fact: i64) -> bool {
    // A clock that went back must not stop it forever.
    (now - last >= DAY_MS || last > now) && newest_fact > last.min(now)
}

/// What the button tells the user.
#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub(in crate::modules::brain) struct Outcome {
    left: usize,
    too_few: bool,
}

/// Nothing new since the last time: the model is not asked again.
async fn tidy(app: &AppHandle, store: &ConfigStore, asked: bool) -> Result<Outcome, String> {
    let _only_one = ONE_AT_A_TIME.lock().await;
    let mem = crate::modules::memory::memory_store(app)?;
    let recording = crate::modules::memory::memory_recording_allowed(store);
    let now = Local::now().timestamp_millis();
    let facts = SocialMemoryService::new(mem).facts_in_use(MAX_FACTS)?;
    let last = store.get(LAST).and_then(|at| at.as_i64()).unwrap_or(0);
    let newest = facts.iter().map(|fact| fact.updated_at).max().unwrap_or(0);
    if facts.len() < MIN_FACTS {
        return Ok(Outcome { left: 0, too_few: true });
    }
    if !recording || !(asked || is_due(now, last, newest)) {
        return Ok(Outcome { left: 0, too_few: false });
    }
    let today = Local::now().format("%Y-%m-%d").to_string();
    let system = load_prompt_no_handle("memory", "tidy", &[("today".to_string(), today)].into_iter().collect())?;
    let (_handle, signal) = turn::TurnAbortHandle::new();
    let reply = turn::run_turn_llm_raw(store, Some(&system), &numbered(&facts), signal, &turn::NullObserver).await.map_err(|error| error.to_string())?;
    // Written before the answer is read: a model that always answers badly is asked once a day, not every 15 minutes.
    crate::modules::settings::set_and_broadcast(app, store, LAST, json!(now))?;
    let left = SocialMemoryService::new(mem).retire_facts(recording, &chosen(&facts, &reply.text)?, now)?;
    log::info!("memory tidy: {left} of {} facts left the list", facts.len());
    Ok(Outcome { left, too_few: false })
}

/// The "Arrumar agora" button. Goes on by itself when the caller gives up waiting.
pub(in crate::modules::brain) async fn tidy_now() -> Result<Outcome, String> {
    let (app, store) = RUNNER.get().ok_or("the app is still starting")?;
    tauri::async_runtime::spawn(async move { tidy(app, store, true).await }).await.map_err(|error| error.to_string())?
}

/// Where the system does not tell (Wayland without X), it runs anyway: a turn of the chat takes the model back.
async fn user_is_away() -> bool {
    let idle = tokio::task::spawn_blocking(crate::power::idle_seconds).await.ok().and_then(Result::ok);
    idle.is_none_or(|seconds| seconds >= AWAY_SECS)
}

pub fn spawn_memory_tidy(app: AppHandle, store: Arc<ConfigStore>) {
    if RUNNER.set((app.clone(), Arc::clone(&store))).is_err() {
        return log::error!("memory tidy started twice");
    }
    tauri::async_runtime::spawn(async move {
        let mut ticker = tokio::time::interval(CHECK_EVERY);
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut wait_until = tokio::time::Instant::now();
        let mut shutdown_rx = crate::shutdown::subscribe();
        ticker.tick().await;
        loop {
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                _ = ticker.tick() => {}
            }
            let is_on = store.get(ENABLED).and_then(|on| on.as_bool()) != Some(false);
            if is_on && tokio::time::Instant::now() >= wait_until && user_is_away().await {
                if let Err(error) = tidy(&app, &store, false).await {
                    log::warn!("memory tidy: {error}");
                    wait_until = tokio::time::Instant::now() + WAIT_AFTER_ERROR;
                }
            }
        }
    });
}

#[cfg(test)]
#[path = "tidy_tests.rs"]
mod tests;
