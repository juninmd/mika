//! Disparo das rotinas: varredura de 20 s que reivindica as vencidas no banco ANTES de rodar,
//! e a execução de uma rotina (turno de fala do LLM + histórico). Mesmo desenho de [`super::super::firing`]
//! — o app fechado na hora marcada dispara no boot, e uma queda do LLM não repete a rotina a cada varredura.

use std::collections::HashMap;

use chrono::{DateTime, Local, TimeZone};
use serde_json::json;
use tauri::AppHandle;

use crate::events::{bus, EventKey};
use crate::modules::chat::proactive::RoutineReply;

use super::super::store::SchedulerStore;
use super::model::{next_after_fire, Routine};

/// Acima disto o app estava fechado na hora marcada e a Mika avisa que atrasou.
const LATE_NOTICE_MS: i64 = 5 * 60_000;
const DETAIL_CHARS: usize = 280;

/// Reivindica as rotinas vencidas em `now`; uma pausada/apagada durante a varredura é pulada.
pub(super) fn claim_due<Tz: TimeZone>(store: &SchedulerStore, now: &DateTime<Tz>) -> Result<Vec<Routine>, String> {
    let mut claimed = Vec::new();
    for routine in store.due_routines(now.timestamp_millis())? {
        if !store.advance_routine(&routine.id, next_after_fire(&routine, now))? {
            continue;
        }
        if its_day_is_over(&routine, now) {
            store.record_run(&routine.id, now.timestamp_millis(), "schedule", "skipped", None)?;
        } else {
            claimed.push(routine);
        }
    }
    Ok(claimed)
}

/// "Seg a sex, 9h" with the computer off on Friday does not speak on Saturday.
fn its_day_is_over<Tz: TimeZone>(routine: &Routine, now: &DateTime<Tz>) -> bool {
    let due = routine.next_run_at.and_then(|at| now.timezone().timestamp_millis_opt(at).single());
    routine.weekdays.is_some() && due.is_some_and(|due| due.date_naive() != now.date_naive())
}

/// Why a routine runs now. `due_at`: the time it was set for, to own up to a delay.
pub(super) enum Cause {
    Clock { due_at: Option<i64> },
    Event { what: String },
    Asked,
}

impl Cause {
    fn origin(&self) -> &'static str {
        match self {
            Self::Clock { .. } => "schedule",
            Self::Event { .. } => "event",
            Self::Asked => "manual",
        }
    }

    fn event_line(&self) -> String {
        match self {
            Self::Event { what } => format!("What set it off: {what}"),
            _ => String::new(),
        }
    }
}

pub(super) fn prompt_vars(routine: &Routine, cause: &Cause, now_ms: i64, locale: &str) -> HashMap<String, String> {
    let late_ms = if let Cause::Clock { due_at: Some(due) } = cause { now_ms - due } else { 0 };
    let late_line = if late_ms > LATE_NOTICE_MS {
        format!("This routine is {} minutes late (the app was closed). Acknowledge it lightly.", late_ms / 60_000)
    } else {
        String::new()
    };
    [("name", routine.name.clone()), ("task", routine.prompt.clone()), ("lateLine", late_line), ("eventLine", cause.event_line()), ("locale", crate::config::locale::language_name(locale).to_string())]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect()
}

fn clip(text: &str) -> String {
    text.chars().take(DETAIL_CHARS).collect()
}

/// The clock and the events are watched apart, but she says one thing at a time.
static ONE_AT_A_TIME: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Roda UMA rotina e grava no histórico.
pub(super) async fn run_routine(app: &AppHandle, store: &SchedulerStore, routine: &Routine, cause: Cause) {
    let _alone = ONE_AT_A_TIME.lock().await;
    let config = match crate::state::config_store(app) {
        Ok(config) => config,
        Err(error) => return log::error!("rotina sem config para falar: {error}"),
    };
    let locale = crate::config::locale::app_locale(&config);
    let now_ms = Local::now().timestamp_millis();
    let (origin, vars) = (cause.origin(), prompt_vars(routine, &cause, now_ms, &locale));
    let reply = match crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &vars) {
        Ok(prompt) => speak(app, &config, &prompt).await,
        Err(error) => return log::error!("rotina sem prompt: {error}"),
    };
    let (status, detail) = run_status(&reply);
    // Only a spoken run notifies: a quiet one ("nada novo") must not ping the user every hour.
    if status == "ok" {
        let source = crate::modules::settings::t("settings.routines.tab.label", &locale);
        bus().publish(EventKey::Notification, json!({ "type": "info", "source": source, "message": routine.name }));
    }
    if let Err(error) = store.record_run(&routine.id, now_ms, origin, status, detail.as_deref()) {
        log::warn!("histórico da rotina não gravado: {error}");
    }
    log::info!("rotina executada ({origin}, {status})");
}

/// History status: `quiet` is the model's choice and is not retried; `silent` is a failed turn.
pub(super) fn run_status(reply: &RoutineReply) -> (&'static str, Option<String>) {
    match reply {
        RoutineReply::Spoken(text) => ("ok", Some(clip(text))),
        RoutineReply::Passed => ("quiet", None),
        RoutineReply::Silent => ("silent", None),
    }
}

async fn speak(app: &AppHandle, config: &crate::config::store::ConfigStore, prompt: &str) -> RoutineReply {
    for _ in 0..2 {
        match crate::modules::chat::proactive::send_routine(app, config, prompt).await {
            RoutineReply::Silent => continue,
            reply => return reply,
        }
    }
    RoutineReply::Silent
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::features::scheduler::routines::model::Trigger;
    use chrono::FixedOffset;

    fn now() -> DateTime<FixedOffset> {
        FixedOffset::east_opt(0).unwrap().with_ymd_and_hms(2026, 12, 11, 12, 0, 0).unwrap()
    }

    fn add(store: &SchedulerStore, id: &str, kind: &'static str, due: i64) {
        let trigger = Trigger { kind, interval_minutes: (kind == "interval").then_some(60), next_run_at: Some(due), ..Trigger::default() };
        store.add_routine(id, id, "faça algo", &trigger, 0).unwrap();
    }

    #[test]
    fn an_interval_routine_is_claimed_once_per_slot_and_moves_one_span_ahead() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "i", "interval", now().timestamp_millis() - 1);
        assert_eq!(claim_due(&store, &now()).unwrap().len(), 1);
        assert!(claim_due(&store, &now()).unwrap().is_empty(), "varredura seguinte não pode repetir");
        assert_eq!(store.get_routine("i").unwrap().unwrap().next_run_at, Some(now().timestamp_millis() + 3_600_000));
    }

    #[test]
    fn a_once_routine_fires_one_time_then_stays_listed_as_done() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "o", "once", now().timestamp_millis());
        assert_eq!(claim_due(&store, &now()).unwrap().len(), 1);
        assert!(claim_due(&store, &now()).unwrap().is_empty());
        let r = store.get_routine("o").unwrap().unwrap();
        assert_eq!((r.enabled, r.next_run_at), (false, None));
    }

    /// 2026-12-11 is a Friday; the mask is Monday to Friday.
    #[test]
    fn a_weekday_routine_missed_on_friday_does_not_run_on_saturday() {
        let store = SchedulerStore::open_in_memory().unwrap();
        let trigger = Trigger { kind: "daily", at_minutes: Some(9 * 60), weekdays: Some(0b1_1111), next_run_at: Some(now().timestamp_millis() - 3 * 3_600_000), ..Trigger::default() };
        for id in ["late", "missed"] {
            store.add_routine(id, id, "faça algo", &trigger, 0).unwrap();
        }
        store.set_routine_enabled("missed", false, None).unwrap();
        assert_eq!(claim_due(&store, &now()).unwrap().len(), 1, "late, but still on its day");

        store.set_routine_enabled("missed", true, trigger.next_run_at).unwrap();
        assert!(claim_due(&store, &(now() + chrono::Duration::days(1))).unwrap().is_empty());
        let missed = store.get_routine("missed").unwrap().unwrap();
        assert_eq!(missed.last_status.as_deref(), Some("skipped"), "the history says why she was quiet");
        assert_eq!(missed.next_run_at, Some(now().timestamp_millis() + (3 * 24 - 3) * 3_600_000), "Monday, 9h");
    }

    #[test]
    fn paused_and_future_routines_are_not_claimed() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "p", "interval", 1);
        store.set_routine_enabled("p", false, Some(1)).unwrap();
        add(&store, "f", "interval", now().timestamp_millis() + 1);
        assert!(claim_due(&store, &now()).unwrap().is_empty());
    }

    fn due_at_zero() -> Cause {
        Cause::Clock { due_at: Some(0) }
    }

    /// Without it the model cannot tell which file arrived, only that the routine runs.
    #[test]
    fn what_set_a_routine_off_reaches_its_prompt() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        let cause = Cause::Event { what: "the program \"Steam\" was just opened.".into() };
        let prompt = crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &prompt_vars(&r, &cause, 0, "pt-BR")).unwrap();
        assert!(prompt.contains("What set it off: the program \"Steam\" was just opened."), "{prompt}");
    }

    #[test]
    fn lateness_is_mentioned_only_past_five_minutes() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        assert_eq!(prompt_vars(&r, &due_at_zero(), LATE_NOTICE_MS, "pt-BR")["lateLine"], "");
        assert!(prompt_vars(&r, &due_at_zero(), 42 * 60_000, "pt-BR")["lateLine"].contains("42 minutes"));
    }

    // A pass is the model's choice: kept apart from a failed turn so it is not retried or notified.
    #[test]
    fn a_pass_is_recorded_quiet_and_a_spoken_run_keeps_its_line() {
        assert_eq!(run_status(&RoutineReply::Passed), ("quiet", None));
        assert_eq!(run_status(&RoutineReply::Silent), ("silent", None));
        assert_eq!(run_status(&RoutineReply::Spoken("oi".into())), ("ok", Some("oi".into())));
    }

    #[test]
    fn the_routine_prompt_offers_the_pass_token() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        let prompt = crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &prompt_vars(&r, &Cause::Asked, 0, "pt-BR")).unwrap();
        assert!(prompt.contains(crate::modules::chat::proactive_novelty::PASS_TOKEN), "{prompt}");
    }

    #[test]
    fn routine_prompt_ships_and_renders_name_and_task() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        let prompt = crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &prompt_vars(&r, &Cause::Asked, 0, "pt-BR")).unwrap();
        assert!(prompt.contains("\"faça algo\"") && prompt.contains("\"a\""), "{prompt}");
        assert!(!prompt.contains("{{"), "placeholder sem renderizar: {prompt}");
    }
}
