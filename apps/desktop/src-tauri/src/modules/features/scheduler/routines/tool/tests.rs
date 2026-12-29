use super::*;

struct Scratch(std::path::PathBuf);
impl Drop for Scratch {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

fn handler() -> (RoutineToolHandler, Scratch) {
    use std::sync::atomic::{AtomicU32, Ordering};
    static COUNTER: AtomicU32 = AtomicU32::new(0);
    let dir = std::env::temp_dir().join(format!("mika-routine-tool-test-{}-{}", std::process::id(), COUNTER.fetch_add(1, Ordering::Relaxed)));
    std::fs::create_dir_all(&dir).unwrap();
    let config = Arc::new(ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap());
    (RoutineToolHandler { store: Arc::new(SchedulerStore::open_in_memory().unwrap()), config, app: None, open_apps: |names| Ok(vec![false; names.len()]) }, Scratch(dir))
}

async fn call(h: &RoutineToolHandler, args: Value) -> Value {
    h.call(args).await.unwrap()
}

async fn create_interval(h: &RoutineToolHandler) -> String {
    let r = call(h, json!({ "action": "create", "name": "água", "prompt": "lembre de beber", "kind": "interval", "amount": 1, "unit": "hours" })).await;
    r["data"]["routine"]["id"].as_str().unwrap().to_string()
}

/// `check:tool-coverage` casa a tool por NOME entre aspas duplas em teste Rust.
#[test]
fn tool_definition_name_is_routine() {
    assert_eq!(definition().name, "routine");
}

#[tokio::test]
async fn denied_when_the_master_toggle_is_off() {
    let (h, _s) = handler();
    h.config.set("scheduler.enabled", json!(false)).unwrap();
    let r = call(&h, json!({ "action": "list" })).await;
    assert_eq!((r["success"].clone(), r["errorCode"].clone()), (json!(false), json!("denied")));
}

#[tokio::test]
async fn create_then_list_returns_the_routine_with_its_next_run() {
    let (h, _s) = handler();
    let id = create_interval(&h).await;
    let list = call(&h, json!({ "action": "list" })).await;
    let r = &list["data"]["routines"][0];
    assert_eq!((r["id"].as_str().unwrap(), r["kind"].clone(), r["intervalMinutes"].clone()), (id.as_str(), json!("interval"), json!(60)));
    assert!(r["nextRunAt"].as_i64().unwrap() > now_ms());
}

#[tokio::test]
async fn create_rejects_blank_text_short_intervals_and_the_past() {
    let (h, _s) = handler();
    for args in [
        json!({ "action": "create", "name": "  ", "prompt": "x", "kind": "daily", "atTime": "09:00" }),
        json!({ "action": "create", "name": "a", "prompt": "x", "kind": "interval", "amount": 1, "unit": "minutes" }),
        json!({ "action": "create", "name": "a", "prompt": "x", "kind": "once", "runAt": 1 }),
        json!({ "action": "create", "name": "a", "prompt": "x", "kind": "weekly" }),
    ] {
        assert_eq!(call(&h, args.clone()).await["errorCode"], json!("invalid_args"), "{args}");
    }
    assert!(h.store.list_routines().unwrap().is_empty(), "nada pode ter sido gravado");
}

#[tokio::test]
async fn pause_then_resume_recomputes_the_next_run_from_now() {
    let (h, _s) = handler();
    let id = create_interval(&h).await;
    let paused = call(&h, json!({ "action": "pause", "id": id })).await;
    assert_eq!(paused["data"]["routine"]["enabled"], json!(false));
    let resumed = call(&h, json!({ "action": "resume", "id": id })).await;
    assert_eq!(resumed["data"]["routine"]["enabled"], json!(true));
    assert!(resumed["data"]["routine"]["nextRunAt"].as_i64().unwrap() >= now_ms() + 59 * 60_000);
}

/// Uma rotina única que já rodou não "ressuscita" sem horário novo.
#[tokio::test]
async fn resuming_a_finished_once_routine_needs_a_new_time() {
    let (h, _s) = handler();
    let r = call(&h, json!({ "action": "create", "name": "a", "prompt": "x", "kind": "once", "amount": 10, "unit": "minutes" })).await;
    let id = r["data"]["routine"]["id"].as_str().unwrap().to_string();
    h.store.advance_routine(&id, None).unwrap();
    assert_eq!(call(&h, json!({ "action": "resume", "id": id })).await["errorCode"], json!("invalid_args"));
    let edited = call(&h, json!({ "action": "update", "id": id, "amount": 30, "unit": "minutes" })).await;
    assert_eq!(edited["data"]["routine"]["enabled"], json!(true), "horário novo recoloca na fila");
}

#[tokio::test]
async fn update_changes_only_what_was_sent() {
    let (h, _s) = handler();
    let id = create_interval(&h).await;
    let r = call(&h, json!({ "action": "update", "id": id, "name": "hidratar" })).await;
    let routine = &r["data"]["routine"];
    assert_eq!((routine["name"].clone(), routine["prompt"].clone(), routine["intervalMinutes"].clone()), (json!("hidratar"), json!("lembre de beber"), json!(60)));
}

#[tokio::test]
async fn changing_only_the_days_of_a_daily_routine_keeps_its_time() {
    let (h, _s) = handler();
    let r = call(&h, json!({ "action": "create", "name": "a", "prompt": "x", "kind": "daily", "atTime": "09:30" })).await;
    let id = r["data"]["routine"]["id"].clone();
    let days = call(&h, json!({ "action": "update", "id": id, "days": ["mon", "tue"] })).await;
    let time = call(&h, json!({ "action": "update", "id": id, "atTime": "10:00" })).await;
    let fields = |r: &Value| (r["data"]["routine"]["atMinutes"].clone(), r["data"]["routine"]["weekdays"].clone());
    assert_eq!((fields(&days), fields(&time)), ((json!(570), json!(3)), (json!(600), json!(3))));
}

/// It has no next run, which for a one-off means finished: neither pausing nor editing may confuse the two.
#[tokio::test]
async fn an_event_routine_is_paused_edited_and_resumed_without_a_clock() {
    let (h, _s) = handler();
    let r = call(&h, json!({ "action": "create", "name": "a", "prompt": "x", "kind": "app", "app": "Steam" })).await;
    let id = r["data"]["routine"]["id"].clone();
    call(&h, json!({ "action": "pause", "id": id })).await;
    let edited = call(&h, json!({ "action": "update", "id": id, "kind": "app", "app": "Spotify" })).await;
    assert_eq!((edited["data"]["routine"]["enabled"].clone(), edited["data"]["routine"]["target"].clone()), (json!(false), json!("Spotify")));
    assert_eq!(call(&h, json!({ "action": "resume", "id": id })).await["data"]["routine"]["enabled"], json!(true));
}

#[tokio::test]
async fn a_routine_for_a_program_is_refused_where_the_windows_cannot_be_read() {
    let (mut h, _s) = handler();
    h.open_apps = |_| Err("no windows on Wayland".into());
    let r = call(&h, json!({ "action": "create", "name": "a", "prompt": "x", "kind": "app", "app": "Steam" })).await;
    assert_eq!(r["errorCode"], json!("not_supported"));
    assert!(h.store.list_routines().unwrap().is_empty());
}

#[tokio::test]
async fn delete_history_and_unknown_ids_report_not_found() {
    let (h, _s) = handler();
    let id = create_interval(&h).await;
    h.store.record_run(&id, 5, "schedule", "ok", Some("beba água")).unwrap();
    assert_eq!(call(&h, json!({ "action": "history", "id": id })).await["data"]["runs"][0]["detail"], json!("beba água"));
    assert_eq!(call(&h, json!({ "action": "delete", "id": id })).await["success"], json!(true));
    for action in ["delete", "pause", "update", "run_now"] {
        assert_eq!(call(&h, json!({ "action": action, "id": id })).await["errorCode"], json!("not_found"), "{action}");
    }
}

#[tokio::test]
async fn run_now_without_the_runtime_is_unavailable_not_a_silent_success() {
    let (h, _s) = handler();
    let id = create_interval(&h).await;
    assert_eq!(call(&h, json!({ "action": "run_now", "id": id })).await["errorCode"], json!("unavailable"));
}

#[tokio::test]
async fn unknown_action_is_an_error() {
    let (h, _s) = handler();
    assert!(h.call(json!({ "action": "explode" })).await.is_err());
}
