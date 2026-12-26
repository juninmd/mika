//! Busca por regex no que foi dito e feito numa sessão ACP: a Mika recupera um link ou um número sem
//! ler a conversa inteira.

use std::collections::HashSet;

use regex::{Regex, RegexBuilder};
use serde_json::Value;

use super::history::{HistoryLog, USER_PROMPT};

const MAX_PATTERN_CHARS: usize = 300;
const MAX_COMPILED_BYTES: usize = 1024 * 1024;
const MAX_MATCH_CHARS: usize = 500;
const CONTEXT_CHARS: usize = 120;

#[derive(Debug, Clone, PartialEq)]
pub struct SearchHit {
    /// Quem escreveu: `agent`, `user` ou `tool`.
    pub from: &'static str,
    pub found: String,
    /// O trecho da linha em volta.
    pub context: String,
}

/// O motor do crate `regex` é linear, então um padrão do modelo não trava a busca.
pub fn pattern(text: &str) -> Result<Regex, String> {
    let text = text.trim();
    if text.is_empty() || text.chars().count() > MAX_PATTERN_CHARS {
        return Err(format!("pattern must have 1 to {MAX_PATTERN_CHARS} characters"));
    }
    RegexBuilder::new(text).case_insensitive(true).size_limit(MAX_COMPILED_BYTES).build().map_err(|error| format!("invalid regex: {error}"))
}

fn clip_start(text: &str, max: usize) -> &str {
    text.char_indices().nth(max).map_or(text, |(at, _)| &text[..at])
}

fn clip_end(text: &str, max: usize) -> &str {
    let extra = text.chars().count().saturating_sub(max);
    text.char_indices().nth(extra).map_or("", |(at, _)| &text[at..])
}

fn strings<'a>(value: &'a Value, out: &mut Vec<&'a str>) {
    match value {
        Value::String(text) => out.push(text),
        Value::Array(items) => items.iter().for_each(|item| strings(item, out)),
        Value::Object(fields) => fields.values().for_each(|field| strings(field, out)),
        _ => {}
    }
}

/// O raciocínio do agente fica de fora: ali há links que ele só cogitou.
fn texts(event: &Value) -> Option<(&'static str, Vec<&str>)> {
    let mut found = Vec::new();
    let from = match event["kind"].as_str()? {
        "agent_message_chunk" => "agent",
        USER_PROMPT => "user",
        "tool_call" | "tool_call_update" => {
            for part in ["title", "rawInput", "content", "rawOutput"] {
                strings(&event["update"][part], &mut found);
            }
            return Some(("tool", found));
        }
        _ => return None,
    };
    found.push(event["text"].as_str()?);
    Some((from, found))
}

fn collect(from: &'static str, text: &str, pattern: &Regex, seen: &mut HashSet<String>, hits: &mut Vec<SearchHit>, limit: usize) {
    // Do fim para o começo: o valor repetido mais novo é o que vale.
    for line in text.lines().rev() {
        for found in pattern.find_iter(line).filter(|found| !found.is_empty()) {
            if hits.len() >= limit {
                return;
            }
            let value = clip_start(found.as_str(), MAX_MATCH_CHARS).to_string();
            if seen.insert(value.clone()) {
                let context = format!("{}{value}{}", clip_end(&line[..found.start()], CONTEXT_CHARS), clip_start(&line[found.end()..], CONTEXT_CHARS));
                hits.push(SearchHit { from, found: value, context: context.trim().to_string() });
            }
        }
    }
}

impl HistoryLog {
    /// Até `limit` valores diferentes, o que o agente disse antes do que passou pelas ferramentas.
    pub fn search(&self, session_id: &str, pattern: &Regex, limit: usize) -> Vec<SearchHit> {
        self.newest_first(session_id, |events| {
            let written: Vec<_> = events.filter_map(texts).collect();
            let (mut seen, mut hits) = (HashSet::new(), Vec::new());
            for source in ["agent", "tool", "user"] {
                for (from, texts) in written.iter().filter(|(from, _)| *from == source) {
                    texts.iter().for_each(|text| collect(from, text, pattern, &mut seen, &mut hits, limit));
                }
            }
            hits
        })
        .unwrap_or_default()
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn log(events: &[Value]) -> HistoryLog {
        let log = HistoryLog::default();
        for event in events {
            let mut event = event.clone();
            event["sessionId"] = json!("s1");
            log.record(event);
        }
        log
    }

    fn found(log: &HistoryLog, regex: &str) -> Vec<(&'static str, String)> {
        log.search("s1", &pattern(regex).unwrap(), 5).into_iter().map(|hit| (hit.from, hit.found)).collect()
    }

    /// O caso do usuário: "abra o link do PR que você gerou com o opencode".
    #[test]
    fn the_pull_request_the_agent_opened_comes_before_the_ones_it_only_listed() {
        let log = log(&[
            json!({ "kind": USER_PROMPT, "text": "abra um PR como o https://github.com/o/r/pull/1" }),
            json!({ "kind": "agent_thought_chunk", "text": "talvez https://github.com/o/r/pull/999" }),
            json!({ "kind": "agent_message_chunk", "text": "Corrigido e PR aberto: https://github.com/" }),
            json!({ "kind": "agent_message_chunk", "text": "o/r/pull/390\n\nBranch: fix/pescoço" }),
            json!({ "kind": "tool_call_update", "update": { "toolCallId": "t", "title": "gh pr list", "rawOutput": { "output": "https://github.com/o/r/pull/388" } } }),
        ]);
        let url = |number: u32| format!("https://github.com/o/r/pull/{number}");
        assert_eq!(found(&log, r"https://\S+/PULL/\d+"), [("agent", url(390)), ("tool", url(388)), ("user", url(1))]);
        assert_eq!(found(&log, "Branch: .+"), [("agent", "Branch: fix/pescoço".to_string())]);
        assert!(found(&log, "nada disso").is_empty() && log.search("outra", &pattern(".").unwrap(), 5).is_empty());
    }

    #[test]
    fn a_long_line_returns_only_the_text_around_the_value_and_the_limit_holds() {
        let log = log(&[json!({ "kind": "agent_message_chunk", "text": format!("{}cobertura 87%{}", "é".repeat(5000), "ã".repeat(5000)) })]);
        let hit = &log.search("s1", &pattern(r"\d+%").unwrap(), 5)[0];
        assert!(hit.found == "87%" && hit.context.contains("cobertura 87%") && hit.context.chars().count() < 300);
        assert_eq!(log.search("s1", &pattern("[éã]{10}|c").unwrap(), 2).len(), 2);
    }

    #[test]
    fn a_pattern_the_model_got_wrong_is_an_error_it_can_read() {
        assert!(pattern("(").unwrap_err().contains("invalid regex"));
        assert!(pattern(" ").is_err() && pattern(&"a".repeat(301)).is_err());
    }
}
