//! Tool `task_steps`: the plan of a longer task, on the desktop while she works through it. Each call sends
//! the whole list again, so there is nothing to keep in sync and the model rereads its own plan.

use std::sync::Arc;
use std::time::{Duration, Instant};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::board::{Kind, Stay, Surface};
use super::Widgets;
use crate::modules::brain::turn::goal;
use crate::modules::tools::{ToolDefinition, ToolHandler};

pub(super) const SURFACE_ID: &str = "steps";
const MAX_STEPS: usize = 12;
const MAX_TITLE_CHARS: usize = 90;
const MAX_GOAL_CHARS: usize = 300;
/// A turn that never says it ended must not leave the card there for ever.
const SILENT_LIMIT: Duration = Duration::from_secs(20 * 60);
const LINGER: Duration = Duration::from_secs(8);

const DESCRIPTION: &str = concat!(
    "Shows the user the steps of a task that takes 3 or more of them, and keeps you on track. ",
    "Call it before the first step and again each time one ends, always with the whole list. ",
    "steps: [{title, state: pending|doing|done|failed}], short titles in their language, one doing at a time. ",
    "Mark done only what a result confirmed; a step that will not happen is failed, and say why in your reply. ",
    "until: only when the user asks you not to stop before something is true (\"não para até achar\"): what has to be true, in one short line, sent once. ",
    "Then every time you finish, a reviewer who sees only the results of your tools checks it, and sends you back if it is not proven. ",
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

fn components(with_goal: bool) -> Value {
    let rows = if with_goal { json!(["goal", "list"]) } else { json!(["list"]) };
    let mut components = json!([
        { "id": "root", "component": "Card", "child": "content" },
        { "id": "content", "component": "Column", "children": rows },
        { "id": "list", "component": "Timeline", "items": { "@path": "/steps" } },
    ]);
    if let Some(list) = components.as_array_mut().filter(|_| with_goal) {
        list.push(json!({ "id": "goal", "component": "Callout", "title": { "@path": "/goal/title" }, "text": { "@path": "/goal/status" }, "tone": { "@path": "/goal/tone" } }));
    }
    components
}

/// Whether the goal is met is said by the review (`brain::turn::goal`), never by the model that works on it.
fn goal_status(state: &str) -> (&'static str, &'static str) {
    match state {
        "checking" => ("widgets.goal.checking", "info"),
        "continue" => ("widgets.goal.continue", "warn"),
        "done" => ("widgets.goal.done", "ok"),
        "blocked" => ("widgets.goal.blocked", "warn"),
        "unmet" => ("widgets.goal.unmet", "danger"),
        "unconfirmed" => ("widgets.goal.unconfirmed", "warn"),
        _ => ("widgets.goal.open", "info"),
    }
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
        let until: String = args["until"].as_str().unwrap_or_default().trim().chars().filter(|c| !c.is_control()).take(MAX_GOAL_CHARS).collect();
        if !until.is_empty() {
            goal::set(&until);
        }
        let shown = self.0.enabled();
        if shown {
            self.0.show_steps(steps, goal::current());
        }
        Ok(json!({ "success": true, "data": { "left": left, "shown": shown } }))
    }
}

impl Widgets {
    fn goal_data(&self, goal: &str, state: &str, reason: &str) -> Value {
        let (key, tone) = goal_status(state);
        let status = [self.translate(key), reason.to_string()].into_iter().filter(|part| !part.is_empty()).collect::<Vec<_>>().join(" ");
        json!({ "title": goal, "status": status, "tone": tone })
    }

    /// `goal`: the one of this turn. The card may still hold the one of the last.
    fn show_steps(&self, steps: Vec<Value>, goal: Option<String>) {
        let unproven = goal.map(|goal| self.goal_data(&goal, "open", ""));
        self.change(|state| {
            let now = Instant::now();
            let known = state.board.data(SURFACE_ID).map(|data| data["goal"].clone()).filter(Value::is_object);
            let had_goal = known.is_some();
            let goal = unproven.map(|new| known.filter(|known| known["title"] == new["title"]).unwrap_or(new));
            // A goal is not over with its last step: the review comes after it, and the end of the turn after that.
            let over = open_steps(&steps) == 0 && goal.is_none();
            let stay = if over { Stay::leaving(now, LINGER) } else { Stay::Silent(now + SILENT_LIMIT) };
            let with_goal = goal.is_some();
            let data = json!({ "steps": steps, "goal": goal });
            if state.board.kind(SURFACE_ID).is_some() && had_goal == with_goal {
                return state.board.set_data(SURFACE_ID, data, stay);
            }
            state.board.put(Surface { id: SURFACE_ID.into(), kind: Kind::Steps, components: components(with_goal), data, stay, held_until: None, pinned: false, source: None, presses: Vec::new() })
        });
    }

    pub(super) fn show_goal(&self, review: &Value) {
        let field = |key: &str| review[key].as_str().unwrap_or_default();
        let goal = self.goal_data(field("goal"), field("state"), field("reason"));
        self.change(|state| state.board.set_key(SURFACE_ID, "goal", goal));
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
                "until": { "type": "string" },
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

    /// The goal sits above the steps and nowhere else; without one there is no empty box.
    #[test]
    fn the_goal_is_drawn_only_when_there_is_one() {
        let ids = |with_goal| components(with_goal).as_array().unwrap().iter().map(|c| c["id"].as_str().unwrap().to_string()).collect::<Vec<_>>();
        assert!(!ids(false).contains(&"goal".to_string()));
        let drawn = components(true);
        assert!(ids(true).contains(&"goal".to_string()));
        assert_eq!(drawn[1]["children"], json!(["goal", "list"]));
    }

    #[test]
    fn a_plan_the_user_could_not_read_is_an_error_that_says_what_to_fix() {
        assert!(parse(&json!({ "steps": [] })).is_err());
        assert!(parse(&json!({ "steps": [{ "title": "a", "state": "done" }, { "title": "" }] })).unwrap_err().contains("step 2"));
        assert!(parse(&json!({ "steps": [{ "title": "a", "state": "quase" }] })).unwrap_err().contains("state must be"));
        assert!(parse(&json!({ "steps": vec![json!({ "title": "a", "state": "done" }); MAX_STEPS + 1] })).is_err());
    }
}
