//! Tool `task_steps`: the plan of a longer task, on the desktop while she works through it. Each call sends
//! the whole list again, so there is nothing to keep in sync and the model rereads its own plan.

use std::sync::Arc;
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::board::{Kind, Stay, Surface};
use super::Widgets;
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub(super) const SURFACE_ID: &str = "steps";
const MAX_STEPS: usize = 12;
const MAX_TITLE_CHARS: usize = 90;
/// A turn that never says it ended must not leave the card there for ever.
const SILENT_LIMIT: Duration = Duration::from_secs(20 * 60);
const LINGER: Duration = Duration::from_secs(8);

const DESCRIPTION: &str = concat!(
    "Shows the user the steps of a task that takes 3 or more of them, and keeps you on track. ",
    "Call it before the first step and again each time one ends, always with the whole list. ",
    "steps: [{title, state: pending|doing|done|failed}], short titles in their language, one doing at a time. ",
    "Mark done only what a result confirmed; a step that will not happen is failed, and say why in your reply. ",
    "Not for a question, a single action or chat."
);

/// The words of the renderer's `Timeline`.
fn drawn(state: &str) -> Option<&'static str> {
    match state {
        "pending" | "" => Some("pending"),
        "doing" => Some("current"),
        "done" => Some("done"),
        "failed" => Some("failed"),
        _ => None,
    }
}

fn parse(args: &Value) -> Result<Vec<Value>, String> {
    let steps = args["steps"].as_array().filter(|steps| !steps.is_empty()).ok_or("steps is empty")?;
    if steps.len() > MAX_STEPS {
        return Err(format!("at most {MAX_STEPS} steps: join the small ones"));
    }
    steps.iter().enumerate().map(|(n, step)| {
        let title: String = step["title"].as_str().unwrap_or_default().trim().chars().filter(|c| !c.is_control()).take(MAX_TITLE_CHARS).collect();
        let state = drawn(step["state"].as_str().unwrap_or_default()).ok_or_else(|| format!("step {}: state must be pending, doing, done or failed", n + 1))?;
        if title.is_empty() { Err(format!("step {} has no title", n + 1)) } else { Ok(json!({ "title": title, "state": state })) }
    }).collect()
}

fn open_steps(steps: &[Value]) -> usize {
    steps.iter().filter(|step| step["state"] == "pending" || step["state"] == "current").count()
}

fn components() -> Value {
    json!([
        { "id": "root", "component": "Card", "child": "list" },
        { "id": "list", "component": "Timeline", "items": { "@path": "/steps" } },
    ])
}

struct StepsTool(Arc<Widgets>);

#[async_trait]
impl ToolHandler for StepsTool {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let steps = match parse(&args) {
            Ok(steps) => steps,
            Err(reason) => return Ok(json!({ "success": false, "error": reason, "errorCode": "invalid_args" })),
        };
        let left = open_steps(&steps);
        let shown = self.0.enabled();
        if shown {
            self.0.show_steps(json!({ "steps": steps }), left == 0);
        }
        Ok(json!({ "success": true, "data": { "left": left, "shown": shown } }))
    }
}

impl Widgets {
    fn show_steps(&self, data: Value, all_over: bool) {
        self.change(|state| {
            let now = Instant::now();
            let stay = if all_over { Stay::leaving(now, LINGER) } else { Stay::Silent(now + SILENT_LIMIT) };
            if state.board.kind(SURFACE_ID).is_some() {
                return state.board.set_data(SURFACE_ID, data, stay);
            }
            state.board.put(Surface { id: SURFACE_ID.into(), kind: Kind::Steps, components: components(), data, stay, held_until: None, source: None })
        });
    }

    /// The turn ended: a plan with steps still open is not going on any more.
    pub(super) fn end_steps(&self) {
        self.change(|state| state.board.let_go(SURFACE_ID, Stay::leaving(Instant::now(), LINGER)));
    }
}

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "task_steps".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "steps": {
                    "type": "array", "minItems": 1, "maxItems": MAX_STEPS,
                    "items": {
                        "type": "object",
                        "properties": { "title": { "type": "string" }, "state": { "type": "string", "enum": ["pending", "doing", "done", "failed"] } },
                        "required": ["title", "state"],
                    },
                },
            },
            "required": ["steps"],
        }),
        plugin_id: "mika.desktop".into(),
        requires_window: false,
    }
}

pub(super) fn register(widgets: Arc<Widgets>) {
    crate::modules::tools::registry().register(definition(), Arc::new(StepsTool(widgets)));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_plan_is_drawn_with_the_words_of_the_timeline_and_counts_what_is_left() {
        assert_eq!(definition().name, "task_steps");
        let steps = parse(&json!({ "steps": [{ "title": " Baixar ", "state": "done" }, { "title": "Instalar", "state": "doing" }, { "title": "Testar" }] })).unwrap();
        assert_eq!(steps, [json!({ "title": "Baixar", "state": "done" }), json!({ "title": "Instalar", "state": "current" }), json!({ "title": "Testar", "state": "pending" })]);
        assert_eq!(open_steps(&steps), 2);
        assert_eq!(open_steps(&[json!({ "state": "done" }), json!({ "state": "failed" })]), 0);
    }

    #[test]
    fn a_plan_the_user_could_not_read_is_an_error_that_says_what_to_fix() {
        assert!(parse(&json!({ "steps": [] })).is_err());
        assert!(parse(&json!({ "steps": [{ "title": "a", "state": "done" }, { "title": "" }] })).unwrap_err().contains("step 2"));
        assert!(parse(&json!({ "steps": [{ "title": "a", "state": "quase" }] })).unwrap_err().contains("state must be"));
        assert!(parse(&json!({ "steps": vec![json!({ "title": "a", "state": "done" }); MAX_STEPS + 1] })).is_err());
    }
}
