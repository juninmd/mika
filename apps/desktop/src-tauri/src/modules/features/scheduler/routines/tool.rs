//! Tool `routine` (LLM e tela de Rotinas): cria, lista, edita, pausa, retoma, apaga, roda agora e
//! lê o histórico das rotinas. A tela chama a MESMA tool que a Mika, sem rota de IPC própria — assim
//! o gate de permissões de tool e o toggle mestre valem para os dois caminhos.

use std::sync::Arc;
use std::time::{SystemTime, UNIX_EPOCH};

use async_trait::async_trait;
use chrono::Local;
use serde_json::{json, Value};
use tauri::AppHandle;
use uuid::Uuid;

use crate::config::store::ConfigStore;
use crate::modules::tools::{ToolDefinition, ToolHandler};

use super::super::store::SchedulerStore;
use super::model::{resolve_trigger, validate_text, Routine, Trigger};

const HISTORY_LIMIT: i64 = 30;

fn now_ms() -> i64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as i64).unwrap_or(0)
}

fn fail(code: &str, message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": code })
}

fn ok(data: Value) -> Value {
    json!({ "success": true, "data": data })
}

fn text_arg(args: &Value, key: &str) -> Option<String> {
    args.get(key).and_then(Value::as_str).map(|s| s.trim().to_string())
}

fn id_arg(args: &Value) -> Result<&str, Value> {
    args.get("id").and_then(Value::as_str).filter(|id| !id.is_empty()).ok_or_else(|| fail("invalid_args", "id is required."))
}

pub(super) fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "routine".into(),
        description: Some(
            "The user's routines: something Mika does by herself on a schedule (speaks a line from the instruction). Call it in the SAME turn they ask. action=create: `name`, `prompt` (the instruction), `kind` once|interval|daily — once: `atTime` \"HH:mm\" or `amount`+`unit` from now; interval: every `amount` `unit` (min 5 minutes); daily: `atTime`. action=list / history(id) / update(id, any field) / pause(id) / resume(id) / run_now(id) / delete(id)."
                .into(),
        ),
        input_schema: json!({
            "type": "object",
            "properties": {
                "action": { "type": "string", "enum": ["create", "list", "update", "pause", "resume", "run_now", "delete", "history"] },
                "id": { "type": "string", "minLength": 1 },
                "name": { "type": "string", "minLength": 1, "maxLength": 80 },
                "prompt": { "type": "string", "minLength": 1, "maxLength": 600, "description": "What Mika should do or say when it runs, in the user's words." },
                "kind": { "type": "string", "enum": ["once", "interval", "daily"] },
                "amount": { "type": "integer", "minimum": 1 },
                "unit": { "type": "string", "enum": ["minutes", "hours", "days"] },
                "atTime": { "type": "string", "pattern": "^([01]\\d|2[0-3]):[0-5]\\d$" },
                "runAt": { "type": "integer", "description": "Epoch ms for kind=once (used by the screen)." },
            },
            "required": ["action"],
        }),
        plugin_id: "mika.scheduler".into(),
        requires_window: false,
    }
}

pub(super) struct RoutineToolHandler {
    pub store: Arc<SchedulerStore>,
    pub config: Arc<ConfigStore>,
    /// `None` só em teste, onde não existe `AppHandle`: `run_now` responde `unavailable`.
    pub app: Option<AppHandle>,
}

fn create(store: &SchedulerStore, args: &Value) -> Value {
    let (name, prompt) = (text_arg(args, "name").unwrap_or_default(), text_arg(args, "prompt").unwrap_or_default());
    if let Err(error) = validate_text(&name, &prompt) {
        return fail("invalid_args", error);
    }
    let kind = args.get("kind").and_then(Value::as_str).unwrap_or("once");
    let trigger = match resolve_trigger(kind, args, &Local::now()) {
        Ok(trigger) => trigger,
        Err(error) => return fail("invalid_args", error),
    };
    match store.add_routine(&Uuid::new_v4().to_string(), &name, &prompt, &trigger, now_ms()) {
        Ok(routine) => ok(json!({ "routine": routine })),
        Err(error) => fail("unavailable", error),
    }
}

/// Um gatilho novo só se o chamador mandou algo que o define (`kind` ou campos de tempo).
fn trigger_from_edit(args: &Value, current: &Routine) -> Result<Option<Trigger>, String> {
    let touches = ["kind", "amount", "unit", "atTime", "runAt"].iter().any(|k| args.get(*k).is_some());
    if !touches {
        return Ok(None);
    }
    let kind = args.get("kind").and_then(Value::as_str).unwrap_or(&current.kind);
    resolve_trigger(kind, args, &Local::now()).map(Some)
}

fn update(store: &SchedulerStore, args: &Value) -> Value {
    let id = match id_arg(args) {
        Ok(id) => id,
        Err(error) => return error,
    };
    let Ok(Some(current)) = store.get_routine(id) else { return fail("not_found", "Routine not found.") };
    let name = text_arg(args, "name").unwrap_or_else(|| current.name.clone());
    let prompt = text_arg(args, "prompt").unwrap_or_else(|| current.prompt.clone());
    if let Err(error) = validate_text(&name, &prompt) {
        return fail("invalid_args", error);
    }
    let trigger = match trigger_from_edit(args, &current) {
        Ok(trigger) => trigger,
        Err(error) => return fail("invalid_args", error),
    };
    let saved = store.update_routine(id, &name, &prompt, trigger.as_ref());
    // Uma rotina única que já rodou volta à fila quando ganha um horário novo.
    let revived = trigger.filter(|_| current.next_run_at.is_none()).map(|t| store.set_routine_enabled(id, true, Some(t.next_run_at)));
    match (saved, revived) {
        (Err(error), _) | (_, Some(Err(error))) => fail("unavailable", error),
        _ => ok(json!({ "routine": store.get_routine(id).ok().flatten() })),
    }
}

/// Pausa guarda o próximo horário; retomar recalcula (intervalo e diária) ou exige horário futuro (única).
fn set_enabled(store: &SchedulerStore, args: &Value, enabled: bool) -> Value {
    let id = match id_arg(args) {
        Ok(id) => id,
        Err(error) => return error,
    };
    let Ok(Some(routine)) = store.get_routine(id) else { return fail("not_found", "Routine not found.") };
    let next = if enabled { resume_at(&routine) } else { Ok(routine.next_run_at) };
    match next.map(|next| store.set_routine_enabled(id, enabled, next)) {
        Ok(Ok(_)) => ok(json!({ "routine": store.get_routine(id).ok().flatten() })),
        Ok(Err(error)) => fail("unavailable", error),
        Err(error) => fail("invalid_args", error),
    }
}

fn resume_at(routine: &Routine) -> Result<Option<i64>, String> {
    if routine.kind == "once" {
        return routine.next_run_at.filter(|at| *at > now_ms()).map(Some).ok_or_else(|| "This once-only routine already ran or its time passed; update it with a new time.".to_string());
    }
    let args = json!({ "amount": routine.interval_minutes, "unit": "minutes", "atTime": routine.at_minutes.map(|m| format!("{:02}:{:02}", m / 60, m % 60)) });
    resolve_trigger(&routine.kind, &args, &Local::now()).map(|t| Some(t.next_run_at))
}

fn delete(store: &SchedulerStore, args: &Value) -> Value {
    let id = match id_arg(args) {
        Ok(id) => id,
        Err(error) => return error,
    };
    match store.delete_routine(id) {
        Ok(true) => ok(json!({ "id": id })),
        Ok(false) => fail("not_found", "Routine not found."),
        Err(error) => fail("unavailable", error),
    }
}

fn history(store: &SchedulerStore, args: &Value) -> Value {
    let id = match id_arg(args) {
        Ok(id) => id,
        Err(error) => return error,
    };
    match store.routine_runs(id, HISTORY_LIMIT) {
        Ok(runs) => ok(json!({ "runs": runs })),
        Err(error) => fail("unavailable", error),
    }
}

impl RoutineToolHandler {
    fn run_now(&self, args: &Value) -> Value {
        let id = match id_arg(args) {
            Ok(id) => id.to_string(),
            Err(error) => return error,
        };
        let Ok(Some(routine)) = self.store.get_routine(&id) else { return fail("not_found", "Routine not found.") };
        let Some(app) = self.app.clone() else { return fail("unavailable", "Running a routine needs the app runtime.") };
        let store = Arc::clone(&self.store);
        tauri::async_runtime::spawn(async move { super::firing::run_routine(&app, &store, &routine, "manual", None).await });
        ok(json!({ "id": id, "started": true }))
    }
}

#[async_trait]
impl ToolHandler for RoutineToolHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !super::super::feature::master_enabled(&self.config) {
            return Ok(super::super::feature::master_disabled_response());
        }
        let store = &*self.store;
        match args.get("action").and_then(Value::as_str).unwrap_or_default() {
            "create" => Ok(create(store, &args)),
            "list" => Ok(store.list_routines().map_or_else(|e| fail("unavailable", e), |routines| ok(json!({ "routines": routines })))),
            "update" => Ok(update(store, &args)),
            "pause" => Ok(set_enabled(store, &args, false)),
            "resume" => Ok(set_enabled(store, &args, true)),
            "run_now" => Ok(self.run_now(&args)),
            "delete" => Ok(delete(store, &args)),
            "history" => Ok(history(store, &args)),
            other => Err(format!("routine: unknown action \"{other}\"")),
        }
    }
}

pub(in crate::modules::features::scheduler) fn register(store: Arc<SchedulerStore>, config: Arc<ConfigStore>, app: AppHandle) {
    let handler = RoutineToolHandler { store, config, app: Some(app) };
    crate::modules::tools::registry().register(definition(), Arc::new(handler));
}

#[cfg(test)]
mod tests;
