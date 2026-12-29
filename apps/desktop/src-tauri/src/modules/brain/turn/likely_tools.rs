//! The deferred tools closest in meaning to what the user just said, with their parameters, at the end of
//! the turn's context. A small model rarely opens the catalog by itself: asked 25 everyday things,
//! qwen3.5:9b called the right tool once; with this and the "speak or act" note, most of the time.
//!
//! It goes with the message and never into the tool list, which is the first thing a provider caches.
//! No threshold: small talk scores as high as a request does, and the block says it can be ignored.

use rig_core::completion::ToolDefinition;

use super::tool_catalog::{self, LazyCatalog};
use crate::modules::brain::tools::prompts;
use crate::modules::memory::episodic::{tool_similarity_to, warm_tool_vectors};

const SHOWN: usize = 5;
/// The start of a description says what the tool is for; the rest is about how, and blurs the match
/// (25 requests, the right tool among the first five: 21 with this much, 19 with everything).
const PURPOSE_CHARS: usize = 200;
/// Past this the parameters are cheaper to load when they are really needed.
const MAX_SCHEMA_CHARS: usize = 3_000;

/// Embeds what each tool is for, in the background; the ones already done cost nothing.
pub(crate) fn warm() {
    let catalog = LazyCatalog::new(tool_catalog::with_catalog(super::tool_definitions(|_| true)));
    warm_tool_vectors(catalog.deferred().map(purpose).collect());
}

/// `None` until the descriptions and the message have vectors: the index of the catalog is still there.
pub(super) fn prompt_block(message: &str) -> Option<String> {
    warm();
    let catalog = LazyCatalog::new(tool_catalog::with_catalog(super::tool_definitions(|_| true)));
    let similarity = tool_similarity_to(message);
    render(&closest(catalog.deferred().cloned().collect(), |tool| similarity(&purpose(tool))))
}

fn purpose(tool: &ToolDefinition) -> String {
    let start: String = tool.description.chars().take(PURPOSE_CHARS).collect();
    format!("{}: {start}", tool.name.as_str().replace('_', " "))
}

fn closest(tools: Vec<ToolDefinition>, similarity: impl Fn(&ToolDefinition) -> Option<f64>) -> Vec<ToolDefinition> {
    let mut ranked: Vec<(f64, ToolDefinition)> = tools.into_iter().filter_map(|tool| Some((similarity(&tool)?, tool))).collect();
    ranked.sort_by(|(a, _), (b, _)| b.total_cmp(a));
    ranked.into_iter().take(SHOWN).map(|(_, tool)| tool).collect()
}

fn render(tools: &[ToolDefinition]) -> Option<String> {
    let lines: Vec<String> = tools.iter().map(line).collect();
    (!lines.is_empty()).then(|| prompts::render(prompts::LIKELY_TOOLS, &[("tools", &lines.join("\n"))]).trim_end().to_string())
}

fn line(tool: &ToolDefinition) -> String {
    let purpose: String = tool.description.chars().take(PURPOSE_CHARS).collect();
    let parameters = tool.parameters.to_string();
    let how = if parameters.len() <= MAX_SCHEMA_CHARS { format!("Parameters: {parameters}") } else { "Load it first to read its parameters.".to_string() };
    format!("- {}: {} {how}", tool.name.as_str(), purpose.replace('\n', " "))
}

#[cfg(test)]
mod tests {
    use rig_core::message::ToolName;
    use serde_json::{json, Value};

    use super::*;

    fn tool(name: &str, description: &str, parameters: Value) -> ToolDefinition {
        ToolDefinition::new(ToolName::new(name).unwrap(), description.to_string(), parameters)
    }

    #[test]
    fn the_closest_tools_come_first_and_only_a_few_of_them() {
        let tools: Vec<ToolDefinition> = (0..8).map(|i| tool(&format!("t{i}"), "x", json!({}))).collect();
        let score = |tool: &ToolDefinition| tool.name.as_str()[1..].parse::<f64>().ok().filter(|n| *n != 7.0);
        let names: Vec<String> = closest(tools, score).iter().map(|tool| tool.name.to_string()).collect();
        assert_eq!(names, ["t6", "t5", "t4", "t3", "t2"], "t7 has no vector yet");
    }

    /// The parameters are the point: without them qwen3.5:9b made names up ("fromUnit", "facets").
    #[test]
    fn each_tool_brings_its_parameters_unless_they_are_huge() {
        let huge = json!({ "properties": { "q": { "description": "x".repeat(MAX_SCHEMA_CHARS) } } });
        let block = render(&[tool("dice", "Rolls dice.\nMany.", json!({ "properties": { "notation": {} } })), tool("mcp_big", "Big.", huge)]).unwrap();
        assert!(block.contains(r#"- dice: Rolls dice. Many. Parameters: {"properties":{"notation":{}}}"#), "{block}");
        assert!(block.contains("- mcp_big: Big. Load it first"), "{block}");
        assert!(block.contains("tool_catalog") && !block.contains("{{"), "{block}");
    }

    #[test]
    fn with_no_vectors_there_is_no_block() {
        assert_eq!(render(&closest(vec![tool("dice", "Rolls.", json!({}))], |_| None)), None);
    }
}
