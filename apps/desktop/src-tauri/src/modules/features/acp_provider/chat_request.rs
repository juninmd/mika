//! O pedido que o laço de turno monta (formato Chat Completions, o do `rig-core`) lido para o ACP.
//! O protocolo só tem "mande este prompt": instruções, histórico e resultados de tools vão no texto,
//! e as imagens como blocos próprios, na posição em que apareceram.

use std::collections::HashMap;
use std::sync::Arc;

use rmcp::model::{ContentBlock, Tool};
use serde_json::{json, Value};

const ANSWER_NOW: &str = "Write only your next message in the conversation, following the instructions above. Do not repeat the conversation nor comment on this format.";
const TOOL_REQUIRED: &str = "You must call one of the available tools before answering.";
const CONTINUE_AFTER_TOOLS: &str = "The tool results above are yours. Continue your reply from them.";

pub struct ChatRequest {
    messages: Vec<Value>,
    pub tools: Vec<Tool>,
    tool_required: bool,
    schema: Option<Value>,
}

/// Texto e imagens de um `content` do Chat Completions, na ordem.
enum Part<'a> {
    Text(&'a str),
    Image { mime: &'a str, data: &'a str },
}

fn data_url(url: &str) -> Option<(&str, &str)> {
    url.strip_prefix("data:")?.split_once(";base64,")
}

fn parts(content: &Value) -> Vec<Part<'_>> {
    if let Some(text) = content.as_str() {
        return vec![Part::Text(text)];
    }
    content.as_array().into_iter().flatten().filter_map(read_part).collect()
}

fn read_part(part: &Value) -> Option<Part<'_>> {
    if part["type"] == "image_url" {
        let (mime, data) = data_url(part.pointer("/image_url/url")?.as_str()?)?;
        return Some(Part::Image { mime, data });
    }
    part["text"].as_str().map(Part::Text)
}

fn tool_of(definition: &Value) -> Option<Tool> {
    let function = &definition["function"];
    let schema = function["parameters"].as_object().cloned().unwrap_or_else(|| json!({ "type": "object" }).as_object().cloned().unwrap_or_default());
    Some(Tool::new(function["name"].as_str()?.to_string(), function["description"].as_str().unwrap_or_default().to_string(), Arc::new(schema)))
}

/// Junta texto corrido e só abre bloco novo quando há uma imagem no meio.
#[derive(Default)]
struct Blocks {
    done: Vec<Value>,
    text: String,
}

impl Blocks {
    fn line(&mut self, text: &str) {
        self.text.push_str(text);
        self.text.push('\n');
    }

    fn content(&mut self, label: &str, content: &Value) {
        self.text.push_str(label);
        for part in parts(content) {
            match part {
                Part::Text(text) => self.line(text),
                Part::Image { mime, data } => {
                    self.flush();
                    self.done.push(json!({ "type": "image", "mimeType": mime, "data": data }));
                }
            }
        }
    }

    fn flush(&mut self) {
        let text = std::mem::take(&mut self.text);
        if !text.trim().is_empty() {
            self.done.push(json!({ "type": "text", "text": text }));
        }
    }

    fn finish(mut self) -> Vec<Value> {
        self.flush();
        self.done
    }
}

impl ChatRequest {
    pub fn parse(body: &[u8]) -> Result<Self, String> {
        let mut body: Value = serde_json::from_slice(body).map_err(|e| format!("pedido ilegível: {e}"))?;
        let Value::Array(messages) = body["messages"].take() else { return Err("pedido sem mensagens".into()) };
        let tools: Vec<Tool> = body["tools"].as_array().into_iter().flatten().filter_map(tool_of).collect();
        Ok(Self {
            tool_required: !tools.is_empty() && body["tool_choice"] == "required",
            schema: body.pointer("/response_format/json_schema/schema").cloned(),
            messages,
            tools,
        })
    }

    /// Os resultados que fecham o pedido: são a resposta às chamadas que o agente deixou suspensas.
    /// Vazio quando a última mensagem é outra coisa (pergunta nova, aviso do laço).
    pub fn closing_tool_results(&self) -> Vec<(String, Vec<ContentBlock>)> {
        let is_tool = |message: &&Value| message["role"] == "tool";
        let mut results: Vec<_> = self.messages.iter().rev().take_while(is_tool).filter_map(tool_result).collect();
        results.reverse();
        results
    }

    pub fn answered_calls(&self) -> Vec<String> {
        self.messages.iter().filter_map(tool_result).map(|(id, _)| id).collect()
    }

    fn system(&self) -> String {
        let texts = self.messages.iter().filter(|m| m["role"] == "system").flat_map(|m| parts(&m["content"]));
        texts.filter_map(|part| if let Part::Text(text) = part { Some(text) } else { None }).collect::<Vec<_>>().join("\n\n")
    }

    pub fn blocks(&self) -> Vec<Value> {
        let mut out = Blocks::default();
        let system = self.system();
        if !system.is_empty() {
            out.line(&format!("# Instructions\n\n{system}\n"));
        }
        let talk: Vec<&Value> = self.messages.iter().filter(|m| m["role"] != "system").collect();
        let (last, earlier) = match talk.split_last() {
            Some((last, earlier)) if last["role"] == "user" => (Some(*last), earlier),
            _ => (None, talk.as_slice()),
        };
        if !earlier.is_empty() {
            out.line("# Conversation so far\n");
            let names = tool_names(&talk);
            earlier.iter().for_each(|message| write_message(&mut out, message, &names));
        }
        out.line("\n# Now\n");
        match last {
            Some(message) => out.content("User: ", &message["content"]),
            None => out.line(CONTINUE_AFTER_TOOLS),
        }
        out.line(&format!("\n{ANSWER_NOW}"));
        if self.tool_required {
            out.line(TOOL_REQUIRED);
        }
        if let Some(schema) = &self.schema {
            out.line(&format!("Your whole message must be one JSON value matching this schema, with no code fence: {schema}"));
        }
        out.finish()
    }
}

fn tool_result(message: &Value) -> Option<(String, Vec<ContentBlock>)> {
    let content = parts(&message["content"]).into_iter().map(|part| match part {
        Part::Text(text) => ContentBlock::text(text),
        Part::Image { mime, data } => ContentBlock::image(data, mime),
    });
    Some((message["tool_call_id"].as_str()?.to_string(), content.collect()))
}

fn tool_calls(message: &Value) -> impl Iterator<Item = &Value> {
    message["tool_calls"].as_array().into_iter().flatten()
}

fn tool_names<'a>(talk: &[&'a Value]) -> HashMap<&'a str, &'a str> {
    talk.iter().flat_map(|m| tool_calls(m)).filter_map(|call| Some((call["id"].as_str()?, call["function"]["name"].as_str()?))).collect()
}

fn write_message(out: &mut Blocks, message: &Value, names: &HashMap<&str, &str>) {
    match message["role"].as_str() {
        Some("assistant") => {
            out.content("You: ", &message["content"]);
            for call in tool_calls(message) {
                let function = &call["function"];
                out.line(&format!("(you called {} with {})", function["name"].as_str().unwrap_or("?"), function["arguments"].as_str().unwrap_or("{}")));
            }
        }
        Some("tool") => {
            let name = message["tool_call_id"].as_str().and_then(|id| names.get(id)).unwrap_or(&"tool");
            out.content(&format!("Result of {name}: "), &message["content"]);
        }
        _ => out.content("User: ", &message["content"]),
    }
}
