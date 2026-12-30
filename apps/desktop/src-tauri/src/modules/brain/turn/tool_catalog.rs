//! Ferramentas sob demanda (`llm.lazyTools`): em vez do catálogo inteiro (nativas + MCP) em todo
//! request, o modelo recebe um núcleo fixo e a tool `tool_catalog`, cuja descrição é o ÍNDICE das
//! demais (nome + primeira frase). Quando precisa de uma delas, chama `tool_catalog` com
//! `action: "load"`, lê os parâmetros na resposta e a executa com `action: "call"`.
//!
//! The list never changes during a turn. It is the first thing in the request, and what a provider has cached
//! (or a local model has already read) is only good up to the first difference: adding the loaded tool to the
//! list made every round after it be read again from the start.
//!
//! Cada servidor MCP novo somava o schema inteiro em todo turno, até em "oi, tudo bem?". O índice
//! custa uma linha por tool; o schema só entra quando a conversa pede.

use std::collections::BTreeSet;

use rig_core::completion::ToolDefinition;
use rig_core::message::{ToolCall, ToolFunction, ToolName};
use serde_json::{json, Value};

use super::interjection;
use crate::modules::tools::long_text::{self, READ_MORE_TOOL};
use crate::modules::tools::ToolRegistry;

pub(crate) const CATALOG_TOOL: &str = "tool_catalog";

/// Sempre oferecidas: as que a conversa comum usa (memória, humor, avatar, lembrete, olhar a tela).
const CORE_TOOLS: [&str; 10] = ["avatar", "match_effect", "memory", "memory_console", "mood", "reminder", "skill", "user_profile", "vision_capture", "voice"];

/// Only worth offering to someone who is there to answer and to watch.
const WITH_THE_USER: [&str; 2] = ["ask", "task_steps"];

const SUMMARY_MAX_CHARS: usize = 90;

/// A small model took "loaded" for "done" and made the answer up: 5 of 16 tries with qwen3.5:4b asked for
/// a quote, none of 8 with this wording.
const LOADED_NOTE: &str = "Loaded, not called: nothing has run and you have no result yet. Call the tool now, before you answer: tool_catalog with action \"call\", its name and its arguments.";

/// The index shows a name and one line; qwen3.5:4b called the tool from that, guessed the parameters three times
/// and gave up (`e2e/specs/tool-choice-evals.spec.ts`).
const REVEALED_NOTE: &str = "If your arguments did not follow the parameters of this tool, call it again. They are:";

/// O catálogo de UM turno. Sem a tool `tool_catalog` na oferta, tudo fica ativo (modo antigo).
pub(crate) struct LazyCatalog {
    all: Vec<ToolDefinition>,
    pinned: BTreeSet<String>,
    lazy: bool,
}

impl LazyCatalog {
    pub(crate) fn new(offered: Vec<ToolDefinition>) -> Self {
        let lazy = offered.iter().any(|tool| tool.name.as_str() == CATALOG_TOOL);
        Self { all: offered, pinned: BTreeSet::new(), lazy }
    }

    /// Tools que este turno já traz carregadas porque o app sabe que a conversa pode precisar delas.
    pub(crate) fn preload(mut self, names: &[&str]) -> Self {
        let known: Vec<String> = self.known(names).map(|tool| tool.name.to_string()).collect();
        self.pinned.extend(known);
        self
    }

    /// O que vai ao provedor: núcleo + as já trazidas pelo turno + o próprio catálogo.
    pub(crate) fn active(&self) -> Vec<ToolDefinition> {
        if !self.lazy {
            return self.all.clone();
        }
        self.all.iter().filter(|tool| self.is_active(tool.name.as_str())).cloned().collect()
    }

    fn is_active(&self, name: &str) -> bool {
        name == CATALOG_TOOL || (name == READ_MORE_TOOL && long_text::any()) || CORE_TOOLS.contains(&name) || (WITH_THE_USER.contains(&name) && interjection::someone_is_there()) || self.pinned.contains(name)
    }

    /// The call a `tool_catalog` call stands for. The arguments come as an object or as its JSON text, the only
    /// form every provider accepts in a schema; text that is not JSON marks the call as cut off.
    pub(crate) fn resolve(&self, call: &ToolCall) -> ToolCall {
        let args = &call.function.arguments;
        // Small models put the one name where `load` takes it.
        let only_name = || args.get("names").and_then(Value::as_array).filter(|names| names.len() == 1).and_then(|names| names[0].as_str());
        let wanted = args.get("name").and_then(Value::as_str).or_else(only_name).filter(|name| *name != CATALOG_TOOL);
        let runs = call.function.name.as_str() == CATALOG_TOOL && args.get("action").and_then(Value::as_str) == Some("call");
        let Some(name) = wanted.filter(|_| runs).and_then(|name| ToolName::new(name).ok()) else { return call.clone() };
        let arguments = args.get("arguments").cloned().unwrap_or_default();
        ToolCall { function: ToolFunction::new(name, arguments), ..call.clone() }
    }

    /// Resposta de `tool_catalog`: `load` descreve as tools pedidas que existem; `search` filtra o índice.
    pub(crate) fn handle(&self, args: &Value) -> Value {
        let names: Vec<&str> = args.get("names").and_then(Value::as_array).map(|items| items.iter().filter_map(Value::as_str).collect()).unwrap_or_default();
        match args.get("action").and_then(Value::as_str) {
            Some("load") => self.load(&names),
            Some("search") => json!({ "success": true, "tools": self.search(args.get("query").and_then(Value::as_str).unwrap_or_default()) }),
            _ => json!({ "success": false, "error": "action must be \"load\", \"search\" or \"call\" (with \"name\" and \"arguments\")" }),
        }
    }

    fn known<'a>(&'a self, names: &'a [&str]) -> impl Iterator<Item = &'a ToolDefinition> {
        self.deferred().filter(move |tool| names.contains(&tool.name.as_str()))
    }

    fn load(&self, names: &[&str]) -> Value {
        let tools: Vec<Value> = self.known(names).map(|tool| json!({ "name": tool.name.as_str(), "description": tool.description, "parameters": tool.parameters })).collect();
        let known: Vec<String> = self.known(names).map(|tool| tool.name.to_string()).collect();
        let unknown: Vec<&str> = names.iter().filter(|name| !known.iter().any(|k| k == *name) && !self.is_active(name)).copied().collect();
        let mut answer = json!({ "success": !known.is_empty() || unknown.is_empty(), "loaded": tools, "unknown": unknown });
        if unknown.len() < names.len() {
            answer["note"] = json!(LOADED_NOTE);
        }
        if let Some(notes) = crate::modules::mcp::instructions::for_tools(&known) {
            answer["serverNotes"] = json!(notes);
        }
        answer
    }

    /// For a call that may have failed because the model never saw the parameters: brings them.
    pub(crate) fn reveal(&self, name: &str) -> Option<String> {
        let unseen = self.deferred().find(|tool| ToolRegistry::normalize_name(tool.name.as_str()) == ToolRegistry::normalize_name(name))?;
        Some(format!("{REVEALED_NOTE} {}", unseen.parameters))
    }

    fn search(&self, query: &str) -> Vec<Value> {
        let query = query.to_lowercase();
        let all: Vec<&str> = query.split(|c: char| !c.is_alphanumeric()).filter(|word| !word.is_empty()).collect();
        // "my" and "de" are in every description, but "PC" may be all there is.
        let long: Vec<&str> = all.iter().copied().filter(|word| word.chars().count() > 2).collect();
        let words = if long.is_empty() { all } else { long };
        let found = |tool: &ToolDefinition| {
            let text = format!("{} {}", tool.name.as_str(), tool.description).to_lowercase();
            words.iter().filter(|word| text.contains(**word)).count()
        };
        let mut ranked: Vec<(usize, &ToolDefinition)> = self.deferred().map(|tool| (found(tool), tool)).filter(|(count, _)| *count > 0 || words.is_empty()).collect();
        ranked.sort_by_key(|(count, _)| std::cmp::Reverse(*count));
        ranked
            .into_iter()
            .map(|(_, tool)| tool)
            .map(|tool| json!({ "name": tool.name.as_str(), "summary": summary(&tool.description) }))
            .collect()
    }

    pub(super) fn deferred(&self) -> impl Iterator<Item = &ToolDefinition> {
        self.all.iter().filter(|tool| !self.is_active(tool.name.as_str()))
    }
}

/// The other tools serve the turn itself: loading, reading on, asking, showing a plan.
pub(super) fn does_something(name: &str) -> bool {
    name != CATALOG_TOOL && name != READ_MORE_TOOL && !WITH_THE_USER.contains(&name)
}

/// O catálogo completo vira núcleo + `tool_catalog` com o índice do resto. Sem nada a adiar
/// (todas no núcleo), devolve a lista como está: a tool extra só custaria tokens.
pub(crate) fn with_catalog(all: Vec<ToolDefinition>) -> Vec<ToolDefinition> {
    let index: Vec<String> = all.iter().filter(|tool| !CORE_TOOLS.contains(&tool.name.as_str()) && !WITH_THE_USER.contains(&tool.name.as_str())).map(|tool| format!("- {}: {}", tool.name.as_str(), summary(&tool.description))).collect();
    if index.is_empty() {
        return all;
    }
    let Ok(name) = ToolName::new(CATALOG_TOOL.to_string()) else { return all };
    let description = format!(
        "More tools exist than are loaded. To use one listed below, call this with action \"load\" and its names to read the parameters, then call this again with action \"call\", its name and its arguments. Use action \"search\" with a query when unsure.\n{}",
        index.join("\n")
    );
    let schema = json!({
        "type": "object",
        "properties": {
            "action": { "type": "string", "enum": ["load", "search", "call"] },
            "names": { "type": "array", "items": { "type": "string" }, "description": "Tool names to load" },
            "query": { "type": "string", "description": "Words to search in tool names and descriptions" },
            "name": { "type": "string", "description": "With \"call\": the tool to run" },
            "arguments": { "type": "string", "description": "With \"call\": the arguments of that tool, as a JSON object" }
        },
        "required": ["action"]
    });
    let mut tools = all;
    tools.push(ToolDefinition::new(name, description, schema));
    tools
}

/// Primeira frase da descrição, cortada: o índice não pode crescer como o catálogo que substitui.
fn summary(description: &str) -> String {
    let first = description.split(['\n', '.']).find(|part| !part.trim().is_empty()).unwrap_or_default().trim();
    match first.char_indices().nth(SUMMARY_MAX_CHARS) {
        Some((cut, _)) => format!("{}…", &first[..cut]),
        None => first.to_string(),
    }
}

/// Tamanho do que vai ao provedor (nome + descrição + schema): o log de cada turno compara modos.
pub(crate) fn offered_chars(tools: &[ToolDefinition]) -> usize {
    tools.iter().map(|tool| tool.name.as_str().len() + tool.description.len() + tool.parameters.to_string().len()).sum()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tool(name: &str, description: &str) -> ToolDefinition {
        ToolDefinition::new(ToolName::new(name.to_string()).unwrap(), description.to_string(), json!({ "type": "object", "properties": { "q": { "type": "string", "description": "x".repeat(400) } } }))
    }

    fn catalog() -> Vec<ToolDefinition> {
        vec![tool("memory", "Search memories."), tool("steam", "Steam library. Owned games and hours."), tool("mcp_github_search", "Search GitHub issues.")]
    }

    fn names(tools: &[ToolDefinition]) -> Vec<String> {
        tools.iter().map(|t| t.name.as_str().to_string()).collect()
    }

    #[test]
    fn a_plain_turn_sends_the_core_and_an_index_instead_of_every_schema() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        let active = lazy.active();
        assert_eq!(names(&active), vec!["memory", CATALOG_TOOL]);
        let index = &active[1].description;
        assert!(index.contains("- steam: Steam library") && index.contains("- mcp_github_search: Search GitHub issues"), "{index}");
        assert!(offered_chars(&active) < offered_chars(&catalog()), "o modo sob demanda tem de mandar menos que o catálogo inteiro");
    }

    #[test]
    fn loading_a_tool_shows_its_parameters_and_leaves_the_list_alone() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        let result = lazy.handle(&json!({ "action": "load", "names": ["steam", "nao_existe"] }));
        assert_eq!(result["loaded"], json!([{ "name": "steam", "description": catalog()[1].description, "parameters": catalog()[1].parameters }]));
        assert_eq!(result["unknown"], json!(["nao_existe"]));
        let nothing = LazyCatalog::new(with_catalog(catalog())).handle(&json!({ "action": "load", "names": ["nao_existe"] }));
        assert!(nothing["note"].is_null(), "there is nothing to call: {nothing}");
        assert_eq!(names(&lazy.active()), vec!["memory", CATALOG_TOOL]);
    }

    #[test]
    fn a_preloaded_tool_is_callable_in_the_first_step() {
        let lazy = LazyCatalog::new(with_catalog(catalog())).preload(&["steam", "nao_existe"]);
        assert_eq!(names(&lazy.active()), vec!["memory", "steam", CATALOG_TOOL]);
    }

    /// The cut result names `read_more`: loading it first would cost a round the model has no way to know about.
    #[test]
    fn read_more_is_callable_as_soon_as_a_result_was_cut() {
        let lazy = LazyCatalog::new(with_catalog(vec![tool("memory", "Search memories."), tool("read_more", "Reads on.")]));
        long_text::first_piece("PAGINA_WEB", "um texto longo", 2);
        assert_eq!(names(&lazy.active()), vec!["memory", "read_more", CATALOG_TOOL]);
    }

    /// A background task has nobody to ask, and its index should not spend a line on it.
    #[tokio::test]
    async fn asking_is_offered_in_a_conversation_and_nowhere_else() {
        let offered = with_catalog(vec![tool("memory", "Search memories."), tool("steam", "Library."), tool("ask", "Asks.")]);
        assert!(!offered[3].description.contains("- ask"), "{}", offered[3].description);
        let lazy = LazyCatalog::new(offered);
        assert_eq!(names(&lazy.active()), vec!["memory", CATALOG_TOOL]);
        interjection::listening(Default::default(), async { assert_eq!(names(&lazy.active()), vec!["memory", "ask", CATALOG_TOOL]) }).await;
    }

    #[test]
    fn search_finds_deferred_tools_by_description_words() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        let found = lazy.handle(&json!({ "action": "search", "query": "github" }));
        assert_eq!(found["tools"], json!([{ "name": "mcp_github_search", "summary": "Search GitHub issues" }]));
    }

    /// "steam library games" matched nothing: the whole query had to appear as it was written.
    #[test]
    fn search_ranks_by_how_many_of_the_words_a_tool_has() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        let found = lazy.handle(&json!({ "action": "search", "query": "my Steam games, search" }));
        assert_eq!(found["tools"].as_array().unwrap().iter().map(|tool| tool["name"].as_str().unwrap()).collect::<Vec<_>>(), ["steam", "mcp_github_search"]);
    }

    #[test]
    fn a_short_word_alone_still_searches() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        assert_eq!(lazy.handle(&json!({ "action": "search", "query": "zz" }))["tools"], json!([]));
    }

    #[test]
    fn without_the_catalog_tool_every_tool_stays_active() {
        let full = LazyCatalog::new(catalog());
        assert_eq!(names(&full.active()), names(&catalog()));
    }

    #[test]
    fn nothing_to_defer_means_no_extra_catalog_tool() {
        assert_eq!(names(&with_catalog(vec![tool("memory", "Search memories.")])), vec!["memory"]);
    }

    #[test]
    fn a_bad_action_is_an_error_the_model_can_read() {
        let lazy = LazyCatalog::new(with_catalog(catalog()));
        assert_eq!(lazy.handle(&json!({ "action": "run" }))["success"], json!(false));
    }

    #[test]
    fn the_catalog_tool_name_is_tool_catalog() {
        assert_eq!(CATALOG_TOOL, "tool_catalog");
    }
}
