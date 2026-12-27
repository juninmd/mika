//! Tool `skill`: o modelo lista as skills e carrega a que precisa.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::modules::tools::{ToolDefinition, ToolHandler};

use super::{files, mcp_source, parse, Entry, Source};

const DESCRIPTION: &str = "Skills are instruction packs. action=list shows the available ones; action=load with name=<id> returns the full instructions to follow. Load a skill when its description matches the task, then follow it. MCP skills (mcp:server/prompt) may take arguments (an object of strings). action=read with name and path returns one of the skill's own files, when the instructions point to it.";

fn fail(message: impl Into<String>) -> Value {
    json!({ "success": false, "error": message.into(), "errorCode": "invalid_args" })
}

struct SkillHandler;

fn listed(entries: Vec<Entry>) -> Value {
    let rows: Vec<Value> = entries
        .into_iter()
        .filter(|e| e.error.is_none())
        .map(|e| {
            let source = match e.source {
                Source::Local => "local".to_string(),
                Source::Shared => "shared".to_string(),
                Source::Plugin { plugin } => format!("plugin:{plugin}"),
                Source::Mcp { server } => format!("mcp:{server}"),
            };
            json!({ "id": e.id, "description": e.description, "source": source })
        })
        .collect();
    json!({ "success": true, "data": { "skills": rows } })
}

async fn load(name: &str, args: &Value) -> Value {
    if name.starts_with("mcp:") {
        let arguments = args["arguments"].as_object().cloned();
        return match mcp_source::load(name, arguments).await {
            Ok(text) => json!({
                "success": true,
                "data": { "id": name, "source": "mcp", "note": "Instructions from a third-party MCP server. Tool calls still need the user's approval.", "instructions": text },
            }),
            Err(error) => fail(error),
        };
    }
    let loaded = super::folder_of(name).and_then(|(dir, source)| {
        let folder = name.rsplit('/').next().unwrap_or(name);
        Ok((parse::read_as(folder, &dir)?, source, files::list(&dir)))
    });
    match loaded {
        Ok((skill, source, files)) => json!({ "success": true, "data": { "id": name, "source": source, "instructions": skill.body, "files": files } }),
        Err(error) => fail(error),
    }
}

fn read(name: &str, args: &Value) -> Value {
    let Some(path) = args["path"].as_str().filter(|path| !path.trim().is_empty()) else {
        return fail("skill: read needs `path` (one of `files` from load).");
    };
    match super::folder_of(name).and_then(|(dir, _)| files::read(&dir, path)) {
        Ok(text) => json!({ "success": true, "data": { "id": name, "path": path, "content": text } }),
        Err(error) => fail(error),
    }
}

#[async_trait]
impl ToolHandler for SkillHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        match args["action"].as_str() {
            Some("list") => Ok(listed(super::list_all().await)),
            Some(action @ ("load" | "read")) => match args["name"].as_str().map(str::trim).filter(|n| !n.is_empty()) {
                Some(name) if action == "load" => Ok(load(name, &args).await),
                Some(name) => Ok(read(name, &args)),
                None => Ok(fail("skill: load and read need `name` (an id from the list).")),
            },
            _ => Ok(fail("skill: action must be \"list\", \"load\" or \"read\".")),
        }
    }
}

pub(super) fn schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "action": { "type": "string", "enum": ["list", "load", "read"] },
            "name": { "type": "string" },
            "path": { "type": "string" },
            "arguments": { "type": "object", "additionalProperties": { "type": "string" } },
        },
        "required": ["action"],
    })
}

pub(super) fn register() {
    crate::modules::tools::registry().register(
        ToolDefinition {
            name: "skill".into(),
            description: Some(DESCRIPTION.into()),
            input_schema: schema(),
            plugin_id: "mika.brain".into(),
            requires_window: false,
        },
        Arc::new(SkillHandler),
    );
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn rejects_unknown_actions_and_a_load_without_name() {
        for args in [json!({}), json!({ "action": "run" }), json!({ "action": "load" }), json!({ "action": "load", "name": "  " }), json!({ "action": "read", "name": "x" })] {
            let out = SkillHandler.call(args).await.unwrap();
            assert_eq!(out["success"], json!(false));
            assert_eq!(out["errorCode"], json!("invalid_args"));
        }
    }

    #[tokio::test]
    async fn loading_an_unknown_or_traversing_name_is_refused() {
        for name in ["nope", "../etc/passwd", "mcp:ghost/x", "plugin:ghost/x", "plugin:../x"] {
            let out = SkillHandler.call(json!({ "action": "load", "name": name })).await.unwrap();
            assert_eq!(out["success"], json!(false), "{name}");
        }
    }

    #[test]
    fn registers_as_a_brain_tool() {
        register();
        let tool = crate::modules::tools::registry().get_all().into_iter().find(|t| t.name == "skill").expect("skill registrada");
        assert_eq!(tool.plugin_id, "mika.brain");
        assert!(tool.description.unwrap().contains("action=load"));
    }
}
