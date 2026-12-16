//! Disparo das rotinas: varredura de 20 s que reivindica as vencidas no banco ANTES de rodar,
//! e a execução de uma rotina (turno de fala do LLM + histórico). Mesmo desenho de [`super::super::firing`]
//! — o app fechado na hora marcada dispara no boot, e uma queda do LLM não repete a rotina a cada varredura.

use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;

use chrono::{DateTime, Local, TimeZone};
use serde_json::json;
use tauri::AppHandle;

use crate::events::{bus, EventKey};
use crate::modules::chat::proactive::RoutineReply;

use super::super::store::SchedulerStore;
use super::model::{next_after_fire, Routine};

const TICK: Duration = Duration::from_secs(20);
/// Acima disto o app estava fechado na hora marcada e a Mika avisa que atrasou.
const LATE_NOTICE_MS: i64 = 5 * 60_000;
const DETAIL_CHARS: usize = 280;

/// Reivindica as rotinas vencidas em `now`; uma pausada/apagada durante a varredura é pulada.
pub(super) fn claim_due<Tz: TimeZone>(store: &SchedulerStore, now: &DateTime<Tz>) -> Result<Vec<Routine>, String> {
    let mut claimed = Vec::new();
    for routine in store.due_routines(now.timestamp_millis())? {
        if store.advance_routine(&routine.id, next_after_fire(&routine, now))? {
            claimed.push(routine);
        }
    }
    Ok(claimed)
}

pub(super) fn prompt_vars(routine: &Routine, now_ms: i64, locale: &str) -> HashMap<String, String> {
    let late_ms = routine.next_run_at.map_or(0, |due| now_ms - due);
    let late_line = if late_ms > LATE_NOTICE_MS {
        format!("This routine is {} minutes late (the app was closed). Acknowledge it lightly.", late_ms / 60_000)
    } else {
        String::new()
    };
    [("name", routine.name.clone()), ("task", routine.prompt.clone()), ("lateLine", late_line), ("locale", crate::config::locale::language_name(locale).to_string())]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v))
        .collect()
}

fn clip(text: &str) -> String {
    text.chars().take(DETAIL_CHARS).collect()
}

/// Roda UMA rotina e grava no histórico. `due_at` é o horário marcado (para o aviso de atraso).
pub(super) async fn run_routine(app: &AppHandle, store: &SchedulerStore, routine: &Routine, origin: &str, due_at: Option<i64>) {
    let config = match crate::state::config_store(app) {
        Ok(config) => config,
        Err(error) => return log::error!("rotina sem config para falar: {error}"),
    };
    let locale = crate::config::locale::app_locale(&config);
    let now_ms = Local::now().timestamp_millis();
    let mut timed = routine.clone();
    timed.next_run_at = due_at;
    let vars = prompt_vars(&timed, now_ms, &locale);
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

async fn sweep(app: &AppHandle, store: &SchedulerStore) {
    let Ok(config) = crate::state::config_store(app) else { return };
    // Desligada, a rotina vencida continua pendente em vez de ser consumida sem falar.
    if !super::super::feature::master_enabled(&config) {
        return;
    }
    let now = Local::now();
    let due = match claim_due(store, &now) {
        Ok(due) => due,
        Err(error) => return log::warn!("varredura de rotinas falhou: {error}"),
    };
    for routine in due {
        let due_at = routine.next_run_at;
        run_routine(app, store, &routine, "schedule", due_at).await;
    }
}

/// Inicia a varredura; a primeira é imediata, então rotinas vencidas com o app fechado disparam no boot.
pub(super) fn spawn(app: AppHandle, store: Arc<SchedulerStore>) {
    tauri::async_runtime::spawn(async move {
        let mut interval = tokio::time::interval(TICK);
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                _ = interval.tick() => {}
            }
            sweep(&app, &store).await;
        }
    });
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
        let trigger = Trigger { kind, interval_minutes: (kind == "interval").then_some(60), at_minutes: None, next_run_at: due };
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

    #[test]
    fn paused_and_future_routines_are_not_claimed() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "p", "interval", 1);
        store.set_routine_enabled("p", false, Some(1)).unwrap();
        add(&store, "f", "interval", now().timestamp_millis() + 1);
        assert!(claim_due(&store, &now()).unwrap().is_empty());
    }

    #[test]
    fn lateness_is_mentioned_only_past_five_minutes() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        assert_eq!(prompt_vars(&r, LATE_NOTICE_MS, "pt-BR")["lateLine"], "");
        assert!(prompt_vars(&r, 42 * 60_000, "pt-BR")["lateLine"].contains("42 minutes"));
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
        let prompt = crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &prompt_vars(&r, 0, "pt-BR")).unwrap();
        assert!(prompt.contains(crate::modules::chat::proactive_novelty::PASS_TOKEN), "{prompt}");
    }

    #[test]
    fn routine_prompt_ships_and_renders_name_and_task() {
        let store = SchedulerStore::open_in_memory().unwrap();
        add(&store, "a", "interval", 0);
        let r = store.get_routine("a").unwrap().unwrap();
        let prompt = crate::modules::chat::load_prompt_no_handle("scheduler", "routine-run", &prompt_vars(&r, 0, "pt-BR")).unwrap();
        assert!(prompt.contains("\"faça algo\"") && prompt.contains("\"a\""), "{prompt}");
        assert!(!prompt.contains("{{"), "placeholder sem renderizar: {prompt}");
    }
}
