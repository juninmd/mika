//! The "what I am doing" card: the model's tool calls (`EventKey::ActionProgress`) as steps with a
//! state each. Pure: text and timing in, data model of the A2UI surface out.

use std::time::{Duration, Instant};

use serde_json::{json, Value};

use super::board::Stay;

pub(super) const SURFACE_ID: &str = "activity";
/// Long enough to read after the last step ended; a failure takes longer to take in.
const LINGER: Duration = Duration::from_secs(6);
const LINGER_AFTER_FAILURE: Duration = Duration::from_secs(12);
/// Longer than any approval or tool deadline.
const SILENT_LIMIT: Duration = Duration::from_secs(10 * 60);
const MAX_STEPS: usize = 5;
const TARGET_CHARS: usize = 60;

/// What a step says before translation: `widgets.step.<key>`, with the target in `{{target}}`.
#[derive(Debug, PartialEq)]
struct Label {
    key: &'static str,
    icon: &'static str,
    target: String,
}

fn label(key: &'static str, icon: &'static str, target: impl Into<String>) -> Option<Label> {
    Some(Label { key, icon, target: target.into() })
}

/// `None` for what is not an action on the computer or the world (memory, mood, avatar): the card is
/// about what the owner asked her to do, not about her thinking.
fn describe(tool: &str, plugin_id: &str, args: &Value) -> Option<Label> {
    let text = |key: &str| args[key].as_str().unwrap_or_default().trim().to_string();
    let action = args["action"].as_str().unwrap_or_default();
    if plugin_id == crate::modules::mcp::register::MCP_PLUGIN_ID {
        return label("connector", "plug", tool.trim_start_matches("mcp_").replace('_', " "));
    }
    match (tool, action) {
        ("desktop", "launch") => match host_of(&text("target")) {
            Some(host) => label("openSite", "globe", host),
            None => label("openApp", "app", text("target")),
        },
        ("pc_control", "volume") => match (args["direction"].as_str(), args["level"].is_number()) {
            (_, true) => label("volumeSet", "volumeUp", args["level"].to_string()),
            (Some("down"), _) => label("volumeDown", "volumeDown", ""),
            (Some("mute"), _) => label("volumeMute", "volumeOff", ""),
            (Some("unmute"), _) => label("volumeUnmute", "volumeUp", ""),
            _ => label("volumeUp", "volumeUp", ""),
        },
        ("pc_control", "media") => label("media", "music", ""),
        ("pc_control", "focus_window") => label("focusWindow", "window", text("title")),
        ("computer", "click_element") => label("click", "click", element_names(args)),
        ("computer", "click" | "double_click" | "drag") => label("clickPoint", "click", ""),
        ("computer", "scroll") => label("scroll", "scroll", ""),
        // Never the text itself: it may be a password, and the card sits on top of everything.
        ("computer", "type_text") => label("typeText", "keyboard", ""),
        ("computer", "key") => label("pressKey", "keyboard", text("combo")),
        ("market_quote", _) => label("quote", "chart", ""),
        ("weather", _) => label("weather", "sun", text("place")),
        ("day_briefing", _) => label("dayBriefing", "calendar", ""),
        ("computer_audio", _) => label("listenComputer", "volumeUp", ""),
        ("now_playing", _) => label("nowPlaying", "music", ""),
        ("steam", "store" | "news") => label("search", "search", if text("query").is_empty() { text("gameName") } else { text("query") }),
        ("anime", _) => label("anime", "calendar", text("title")),
        ("web", "search" | "pictures") => label("search", "search", text("query")),
        ("game_knowledge", "ask" | "map" | "pictures") => label("search", "search", if text("query").is_empty() { text("game") } else { text("query") }),
        ("game_knowledge", "free") => label("freeGames", "search", ""),
        ("game_knowledge", "records") => label("search", "search", format!("speedrun {}", text("game")).trim_end()),
        ("web", "fetch") => label("readPage", "globe", host_of(&text("url")).unwrap_or_default()),
        ("vision_capture" | "vision_read", _) => label("lookScreen", "eye", ""),
        // Only the way in: later steps would sit on top of the game.
        ("minecraft", "join") => label("joinMinecraft", "app", ""),
        ("reminder", "schedule") => label("reminder", "bell", ""),
        ("routine", "create") => label("routine", "bell", ""),
        _ => None,
    }
}

fn host_of(target: &str) -> Option<String> {
    let url = url::Url::parse(target).ok().filter(|url| matches!(url.scheme(), "http" | "https"))?;
    url.host_str().map(|host| host.trim_start_matches("www.").to_string())
}

fn element_names(args: &Value) -> String {
    match args["names"].as_array() {
        Some(names) => names.iter().filter_map(Value::as_str).collect::<Vec<_>>().join(" "),
        None => args["name"].as_str().unwrap_or_default().to_string(),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum State {
    Running,
    Waiting,
    Done,
    Denied,
    Cancelled,
    NoPermission,
    Failed,
}

impl State {
    fn read(phase: &str, result: &Value) -> Option<Self> {
        Some(match phase {
            "running" => Self::Running,
            "waiting" => Self::Waiting,
            "finished" if result["success"] == json!(true) => Self::Done,
            "finished" => match (result["error"].as_str(), result["errorCode"].as_str()) {
                (Some("user_denied"), _) => Self::Denied,
                (Some("cancelled"), _) => Self::Cancelled,
                (_, Some("permission_denied")) => Self::NoPermission,
                _ => Self::Failed,
            },
            _ => return None,
        })
    }

    fn name(self) -> &'static str {
        match self {
            Self::Running => "running",
            Self::Waiting => "waiting",
            Self::Done => "done",
            Self::Denied => "denied",
            Self::Cancelled => "cancelled",
            Self::NoPermission => "noPermission",
            Self::Failed => "failed",
        }
    }

    fn is_over(self) -> bool {
        !matches!(self, Self::Running | Self::Waiting)
    }
}

struct Step {
    call: String,
    icon: &'static str,
    title: String,
    state: State,
    /// System volume after the action, 0 to 100, for the bar.
    level: Option<f64>,
}

#[derive(Default)]
pub(super) struct Activity {
    steps: Vec<Step>,
}

impl Activity {
    /// Takes one `ActionProgress` payload in. `false` when there is nothing to show for it.
    pub(super) fn observe(&mut self, event: &Value, t: &dyn Fn(&str) -> String) -> bool {
        let Some(state) = State::read(event["phase"].as_str().unwrap_or_default(), &event["result"]) else { return false };
        let call = event["id"].as_str().unwrap_or_default();
        if let Some(step) = self.steps.iter_mut().find(|step| step.call == call) {
            step.state = state;
            step.level = level_after(&event["result"]).filter(|_| state == State::Done);
            return true;
        }
        // A call that ended is never the first thing heard of it, unless its card already left.
        if state.is_over() {
            return false;
        }
        let tool = event["tool"].as_str().unwrap_or_default();
        let Some(label) = describe(tool, event["pluginId"].as_str().unwrap_or_default(), &event["args"]) else { return false };
        self.steps.push(Step { call: call.into(), icon: label.icon, title: title(&label, t), state, level: None });
        if self.steps.len() > MAX_STEPS {
            let oldest_over = self.steps.iter().position(|step| step.state.is_over()).unwrap_or(0);
            self.steps.remove(oldest_over);
        }
        true
    }

    pub(super) fn clear(&mut self) {
        self.steps.clear();
    }

    /// While something is still going on, counted from its last news: a lost "finished" must not leave
    /// the card there for ever.
    pub(super) fn stay(&self, now: Instant) -> Stay {
        if self.steps.iter().any(|step| !step.state.is_over()) {
            return Stay::Silent(now + SILENT_LIMIT);
        }
        let failed = self.steps.iter().any(|step| matches!(step.state, State::Failed | State::NoPermission));
        Stay::leaving(now, if failed { LINGER_AFTER_FAILURE } else { LINGER })
    }

    pub(super) fn data(&self, t: &dyn Fn(&str) -> String) -> Value {
        let steps: Vec<Value> = self
            .steps
            .iter()
            .map(|step| {
                json!({
                    "icon": step.icon,
                    "title": step.title,
                    "state": step.state.name(),
                    "stateLabel": t(&format!("widgets.state.{}", step.state.name())),
                    "level": step.level.unwrap_or(-1.0),
                })
            })
            .collect();
        json!({ "steps": steps })
    }
}

/// `pc_control` reports the volume it left the system at.
fn level_after(result: &Value) -> Option<f64> {
    result["after"].as_f64().or_else(|| result["data"]["after"].as_f64())
}

fn title(label: &Label, t: &dyn Fn(&str) -> String) -> String {
    let target: String = label.target.split_whitespace().collect::<Vec<_>>().join(" ");
    let target = match target.char_indices().nth(TARGET_CHARS) {
        Some((end, _)) => format!("{}…", target[..end].trim_end()),
        None => target,
    };
    t(&format!("widgets.step.{}", label.key)).replace("{{target}}", &target).trim().to_string()
}

/// The surface: one row per step, from the data model.
pub(super) fn components() -> Value {
    json!([
        { "id": "root", "component": "Card", "child": "steps" },
        { "id": "steps", "component": "Column", "children": { "path": "/steps", "componentId": "step" } },
        {
            "id": "step", "component": "ActionStep",
            "icon": { "@path": "icon" }, "title": { "@path": "title" },
            "state": { "@path": "state" }, "stateLabel": { "@path": "stateLabel" }, "level": { "@path": "level" },
        },
    ])
}

#[cfg(test)]
#[path = "activity_tests.rs"]
mod tests;
