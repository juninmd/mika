//! A code agent working in the background: what it is doing, for how long, and the button that stops it.

use std::collections::HashMap;

use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::{Change, Translate};
use crate::modules::widgets::own::{OwnCard, Press, Stays};

const STEPS_SHOWN: usize = 4;
const SECONDS_AFTER_THE_END: u64 = 60;

/// The tasks that are running.
#[derive(Default)]
pub(super) struct Agents(HashMap<String, Running>);

#[derive(Default)]
struct Running {
    /// The last ones: the bus only says the newest.
    steps: Vec<String>,
    has_card: bool,
}

impl Agents {
    pub(super) fn not_drawn(&mut self) {
        self.0.values_mut().for_each(|task| task.has_card = false);
    }

    pub(super) fn react(&mut self, task: &Value, t: Translate) -> Option<Change> {
        let id = task["id"].as_str()?;
        if task["status"] != "running" {
            let steps = self.0.remove(id)?.steps;
            return Some(Change::Show(finished(id, task, &steps, t)));
        }
        let Running { steps, has_card } = self.0.entry(id.into()).or_default();
        if let Some(step) = task["step"].as_str().filter(|step| steps.last().is_none_or(|last| last != step)) {
            steps.push(step.into());
            steps.drain(..steps.len().saturating_sub(STEPS_SHOWN));
        }
        let data = data(task, steps, t);
        let had_card = std::mem::replace(has_card, true);
        Some(if had_card { Change::Update { id: card_id(id), data } } else { Change::Show(working(id, task, data, t)) })
    }
}

fn card_id(id: &str) -> String {
    format!("{}{id}", crate::modules::widgets::own::AGENT_PREFIX)
}

fn data(task: &Value, steps: &[String], t: Translate) -> Value {
    let last = steps.len().saturating_sub(1);
    let mut items: Vec<Value> = steps.iter().enumerate().map(|(index, step)| json!({ "title": step, "state": if index == last { "current" } else { "done" } })).collect();
    if items.is_empty() {
        items.push(json!({ "title": t("widgets.agent.starting"), "state": "current" }));
    }
    let status = if task["waiting"] == true { t("widgets.agent.waiting") } else { plan(task, t).unwrap_or_default() };
    json!({ "steps": items, "status": status })
}

fn plan(task: &Value, t: Translate) -> Option<String> {
    let (done, total) = (task["planDone"].as_u64()?, task["planTotal"].as_u64().filter(|total| *total > 0)?);
    Some(t("widgets.agent.plan").replace("{{done}}", &done.to_string()).replace("{{total}}", &total.to_string()))
}

fn heading(task: &Value) -> Rows {
    let text = |key: &str| task[key].as_str().unwrap_or_default().to_string();
    Rows::titled(&text("agent")).caption("folder", &super::draw::plain(&text("folder")))
}

fn working(id: &str, task: &Value, data: Value, t: Translate) -> OwnCard {
    let components = heading(task)
        .row("steps", json!({ "component": "Timeline", "items": { "@path": "/steps" } }))
        .caption("status", "")
        .row("time", json!({ "component": "Elapsed", "since": task["startedAt"], "label": t("widgets.agent.time") }))
        .buttons(&[Button::new("stop", t("widgets.agent.stop"))])
        .done();
    let components = bound(components, "status", "/status");
    let stop = Press::Run { tool: "stop_code_agent", args: json!({ "taskId": id }) };
    OwnCard { id: card_id(id), components, data, stays: Stays::UntilClosed, presses: vec![("stop", stop)] }
}

fn bound(mut components: Value, id: &str, path: &str) -> Value {
    if let Some(text) = components.as_array_mut().into_iter().flatten().find(|component| component["id"] == id) {
        text["text"] = json!({ "@path": path });
    }
    components
}

fn finished(id: &str, task: &Value, steps: &[String], t: Translate) -> OwnCard {
    let (state, key) = match task["status"].as_str() {
        Some("completed") => ("done", "widgets.agent.done"),
        Some("cancelled") => ("failed", "widgets.agent.stopped"),
        _ => ("failed", "widgets.agent.failed"),
    };
    let minutes = task["elapsedSeconds"].as_u64().unwrap_or_default().div_ceil(60).to_string();
    let mut items: Vec<Value> = steps.iter().map(|step| json!({ "title": step, "state": "done" })).collect();
    items.push(json!({ "title": t(key).replace("{{minutes}}", &minutes), "state": state }));
    let components = heading(task).row("steps", json!({ "component": "Timeline", "items": items })).done();
    OwnCard { id: card_id(id), components, data: json!({}), stays: Stays::For(SECONDS_AFTER_THE_END), presses: Vec::new() }
}
