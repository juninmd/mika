//! `hooks.json` (Agent Plugins 1.1.0). Mesmo isolamento do MCP: evento ou handler ruim é pulado sozinho.

use std::collections::BTreeMap;

use serde_json::Value;

use super::manifest::{Issue, SpecVersion};
use super::mcp_config::{closed, component, string_list};
use super::paths::{self, Roots};

pub const HOOKS_FILE: &str = "hooks.json";

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Event {
    SessionStart,
    UserPromptSubmit,
    PreToolUse,
    PostToolUse,
    Stop,
}

impl Event {
    const ALL: [Self; 5] = [Self::SessionStart, Self::UserPromptSubmit, Self::PreToolUse, Self::PostToolUse, Self::Stop];

    pub fn name(self) -> &'static str {
        match self {
            Self::SessionStart => "SessionStart",
            Self::UserPromptSubmit => "UserPromptSubmit",
            Self::PreToolUse => "PreToolUse",
            Self::PostToolUse => "PostToolUse",
            Self::Stop => "Stop",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Handler {
    pub command: String,
    pub args: Vec<String>,
}

pub type Hooks = BTreeMap<Event, Vec<Handler>>;

fn handler(value: &Value, spec: SpecVersion, roots: &Roots) -> Result<Handler, String> {
    let entry = value.as_object().ok_or("handler tem de ser um objeto")?;
    closed(entry, &["command", "args"], spec)?;
    let token = entry.get("command").and_then(Value::as_str).ok_or("command ausente")?;
    let args = string_list(entry.get("args"), "args")?.iter().map(|arg| roots.expand(arg)).collect();
    Ok(Handler { command: paths::command(token, roots)?, args })
}

pub fn parse(document: &Value, spec: SpecVersion, roots: &Roots) -> Result<(Hooks, Vec<Issue>), String> {
    let (mut hooks, mut issues) = (Hooks::new(), Vec::new());
    for (name, handlers) in component(document, spec, "hooks", "hooks")? {
        let Some(event) = Event::ALL.into_iter().find(|event| event.name() == name) else {
            issues.push(Issue::new("hook", name.clone(), "evento desconhecido"));
            continue;
        };
        let Some(handlers) = handlers.as_array().filter(|list| !list.is_empty()) else {
            issues.push(Issue::new("hook", name.clone(), "tem de ser uma lista com ao menos um handler"));
            continue;
        };
        for value in handlers {
            match handler(value, spec, roots) {
                Ok(handler) => hooks.entry(event).or_default().push(handler),
                Err(error) => issues.push(Issue::new("hook", name.clone(), error)),
            }
        }
    }
    Ok((hooks, issues))
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::super::test_support::{schema, Temp};
    use super::*;

    /// Quem escreve política em `PreToolUse` não pode perdê-la porque outro evento tem erro de digitação.
    #[test]
    fn a_bad_event_or_handler_never_drops_the_good_ones() {
        let temp = Temp::new();
        temp.hook("check", "");
        let roots = Roots::prepare(&temp.plugin(), &temp.data()).unwrap();
        let document = json!({ "$schema": schema("1.1.0", "hooks"), "hooks": {
            "PreToolUse": [{ "command": "./hooks/check", "args": ["${PLUGIN_ROOT}/p.json"] }, { "command": "./missing" }, { "command": "node", "timeout": 5 }],
            "preToolUse": [{ "command": "node" }],
            "Stop": [],
        }});
        let (hooks, issues) = parse(&document, SpecVersion::V1_1, &roots).unwrap();
        assert_eq!(hooks.keys().collect::<Vec<_>>(), [&Event::PreToolUse]);
        assert_eq!(hooks[&Event::PreToolUse].len(), 1);
        assert_eq!(hooks[&Event::PreToolUse][0].args, [roots.expand("${PLUGIN_ROOT}/p.json")]);
        assert_eq!(issues.len(), 4, "{issues:?}");
    }
}
