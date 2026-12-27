//! `tool_profile`: a visão portável de uma chamada, para o hook não precisar conhecer as tools da Mika.
//! Só sai quando a Mika tem certeza do que a chamada faz; perfil errado é promessa falsa (spec §7.3.6).
//!
//! Ela não tem tool de shell nem de arquivo, então os perfis são `mcp`, `web.search` e `web.fetch`.

use serde_json::{json, Map, Value};

use crate::modules::mcp;

fn web(args: &Value) -> Option<Value> {
    match args["action"].as_str()? {
        "search" => {
            let query = args["query"].as_str().filter(|query| !query.trim().is_empty())?;
            Some(json!({ "name": "web.search", "input": { "queries": [query] } }))
        }
        "fetch" => {
            let url = args["url"].as_str()?;
            let parsed = url::Url::parse(url).ok()?;
            matches!(parsed.scheme(), "http" | "https").then(|| json!({ "name": "web.fetch", "input": { "url": url } }))
        }
        _ => None,
    }
}

pub fn before(tool: &str, args: &Value) -> Option<Value> {
    if let Some(upstream) = mcp::upstream_tool_name(tool) {
        let arguments = if args.is_object() { args.clone() } else { json!({}) };
        return Some(json!({ "name": "mcp", "input": { "name": upstream, "arguments": arguments } }));
    }
    if tool == "web" { web(args) } else { None }
}

/// O `CallToolResult` como a Mika o entrega ao modelo. `Err` = falha de transporte, sem perfil.
fn mcp_result(outcome: &Result<Value, String>) -> Option<Value> {
    let value = outcome.as_ref().ok()?;
    if value["success"] == json!(false) {
        return Some(json!({ "content": [{ "type": "text", "text": value["error"].as_str()? }], "isError": true }));
    }
    let blocks: Vec<Value> = ["content", "structuredContent"]
        .iter()
        .filter_map(|key| value["data"][key].as_str())
        .map(|text| json!({ "type": "text", "text": text }))
        .collect();
    Some(json!({ "content": blocks }))
}

fn search_result(outcome: &Result<Value, String>) -> Option<Value> {
    let results = outcome.as_ref().ok()?["data"]["results"].as_array()?;
    let items: Vec<Value> = results
        .iter()
        .filter(|row| row["url"].as_str().is_some_and(|url| !url.is_empty()))
        .map(|row| {
            let mut item = Map::from_iter([("url".to_string(), row["url"].clone()), ("title".to_string(), json!(row["title"].as_str().unwrap_or_default()))]);
            if let Some(snippet) = row["snippet"].as_str().filter(|text| !text.is_empty()) {
                item.insert("snippet".into(), json!(snippet));
            }
            Value::Object(item)
        })
        .collect();
    Some(json!({ "items": items }))
}

/// `web.fetch` não tem perfil no resultado: ele exige o status HTTP, que a tool `web` não informa.
pub fn after(tool: &str, args: &Value, outcome: &Result<Value, String>) -> Option<Value> {
    let mut profile = before(tool, args)?;
    let result = match profile["name"].as_str()? {
        "mcp" => mcp_result(outcome)?,
        "web.search" => search_result(outcome)?,
        _ => return None,
    };
    profile["result"] = result;
    Some(profile)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_pure_search_or_fetch_gets_a_web_profile() {
        assert_eq!(before("web", &json!({ "action": "search", "query": "mika" })).unwrap(), json!({ "name": "web.search", "input": { "queries": ["mika"] } }));
        assert_eq!(before("web", &json!({ "action": "fetch", "url": "https://x.dev/a" })).unwrap()["input"]["url"], json!("https://x.dev/a"));
        for (tool, args) in [
            ("web", json!({ "action": "fetch", "url": "x.dev" })),
            ("web", json!({ "action": "search", "query": " " })),
            ("web", json!({})),
            ("desktop", json!({ "action": "search", "query": "x" })),
        ] {
            assert_eq!(before(tool, &args), None, "{tool} {args}");
        }
    }

    #[test]
    fn a_search_result_never_invents_a_snippet_and_a_failure_has_no_profile() {
        let args = json!({ "action": "search", "query": "x" });
        let found = Ok(json!({ "success": true, "data": { "results": [{ "url": "https://a", "title": "A", "snippet": "" }, { "url": "https://b", "title": "B", "snippet": "s" }] } }));
        assert_eq!(after("web", &args, &found).unwrap()["result"], json!({ "items": [{ "url": "https://a", "title": "A" }, { "url": "https://b", "title": "B", "snippet": "s" }] }));
        assert_eq!(after("web", &args, &Ok(json!({ "success": false, "error": "fora do ar" }))), None);
        assert_eq!(after("web", &json!({ "action": "fetch", "url": "https://a" }), &found), None);
    }

    #[test]
    fn an_mcp_error_is_a_completed_result_but_a_broken_transport_is_not() {
        assert_eq!(mcp_result(&Ok(json!({ "success": false, "error": "boom" }))).unwrap()["isError"], json!(true));
        assert_eq!(mcp_result(&Ok(json!({ "success": true, "data": { "content": "ok" } }))).unwrap(), json!({ "content": [{ "type": "text", "text": "ok" }] }));
        assert_eq!(mcp_result(&Err("caiu".into())), None);
    }
}
