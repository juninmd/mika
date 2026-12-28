//! O agente ACP no lugar do servidor HTTP: recebe o pedido Chat Completions que o `rig-core` já sabe
//! escrever e responde nos mesmos quadros que um provedor compatível mandaria. Turno, visão, papéis de
//! fundo e tools seguem o código de sempre, sem saber que há um processo do outro lado.

use std::path::PathBuf;
use std::sync::Arc;

use async_stream::try_stream;
use futures::Stream;
use rig_core::driver::{Exchange, Opened, Opening, Transport};
use rig_core::error::ProviderError;
use rig_core::providers::openai::wire::Chat;
use rig_core::wire::{Body, Encoded, Mode, WireFrame};
use serde_json::{json, Value};

use super::chat_request::ChatRequest;
use super::connection::{connect, PromptEnd, PromptRequest};
use super::round::{forget, resume, Round, Step};
use crate::modules::integrations::settings::AcpAgent;

/// O bastante para falar com o agente sem voltar à config: vale do começo ao fim de um turno.
#[derive(Debug)]
pub struct Target {
    pub agent: AcpAgent,
    pub cwd: PathBuf,
    pub model: Option<String>,
    pub low_effort: bool,
}

#[derive(Debug, Clone)]
pub struct AcpTransport(pub Arc<Target>);

impl Transport<Chat> for AcpTransport {
    fn send(&self, payload: Encoded, exchange: Exchange) -> Opening<WireFrame> {
        let target = Arc::clone(&self.0);
        Opening::new(async move {
            let Body::Bytes(body) = payload.request.into_body() else {
                return Err(ProviderError::Provider("o agente ACP não recebe upload de arquivo".into()));
            };
            let request = ChatRequest::parse(&body).map_err(ProviderError::Provider)?;
            let round = open_round(&target, request).await.map_err(ProviderError::Provider)?;
            match exchange.mode {
                Mode::Streaming => Ok(Opened::new(frames(round))),
                Mode::Unary => {
                    let reply = whole_reply(round).await.map_err(ProviderError::Provider)?;
                    Ok(Opened::new(futures::stream::once(async move { Ok(WireFrame::Bytes(reply.to_string().into_bytes())) })))
                }
            }
        })
    }
}

async fn open_round(target: &Target, request: ChatRequest) -> Result<Round, String> {
    let tools: Vec<String> = request.tools.iter().map(|tool| tool.name.to_string()).collect();
    let results = request.closing_tool_results();
    if let Some(round) = resume(results, &tools) {
        return Ok(round);
    }
    forget(&request.answered_calls());
    let connection = connect(&target.agent, &target.cwd).await?;
    let blocks = request.blocks();
    if !connection.accepts_images() && blocks.iter().any(|block| block["type"] == "image") {
        return Err(format!("{} não aceita imagem pelo ACP; escolha outro provedor para a visão", target.agent.name));
    }
    let prompt = connection.prompt(PromptRequest { model: target.model.clone(), low_effort: target.low_effort, tools: request.tools, blocks }).await?;
    Ok(Round::new(prompt, tools))
}

fn chunk(delta: Value, finish_reason: Option<&str>) -> WireFrame {
    WireFrame::Text(json!({ "object": "chat.completion.chunk", "choices": [{ "index": 0, "delta": delta, "finish_reason": finish_reason }] }).to_string())
}

fn finish_reason(end: &PromptEnd) -> Result<&'static str, String> {
    match end.stop_reason.as_str() {
        "max_tokens" => Ok("length"),
        "refusal" => Ok("content_filter"),
        "cancelled" => Err("o agente cancelou a resposta".into()),
        _ => Ok("stop"),
    }
}

/// Uso no nome dos campos do Chat Completions. O agente só informa no fim do pedido, somando as rodadas.
fn usage(end: &PromptEnd) -> Value {
    let count = |key: &str| end.usage[key].as_u64().unwrap_or(0);
    let cached = count("cachedReadTokens");
    let input = count("inputTokens") + cached + count("cachedWriteTokens");
    let output = count("outputTokens") + count("thoughtTokens");
    json!({ "prompt_tokens": input, "completion_tokens": output, "total_tokens": input + output, "prompt_tokens_details": { "cached_tokens": cached } })
}

fn tool_calls(calls: &[(String, String, Value)]) -> Value {
    let call = |(index, (id, name, arguments)): (usize, &(String, String, Value))| {
        json!({ "index": index, "id": id, "type": "function", "function": { "name": name, "arguments": arguments.to_string() } })
    };
    calls.iter().enumerate().map(call).collect()
}

fn frames(mut round: Round) -> impl Stream<Item = Result<WireFrame, ProviderError>> {
    try_stream! {
        loop {
            match round.next().await.map_err(ProviderError::Provider)? {
                Step::Text(text) => yield chunk(json!({ "content": text }), None),
                Step::Alive => yield chunk(json!({}), None),
                Step::Calls(calls) => {
                    round.park();
                    yield chunk(json!({ "tool_calls": tool_calls(&calls) }), None);
                    yield chunk(json!({}), Some("tool_calls"));
                    break;
                }
                Step::End(end) => {
                    let reason = finish_reason(&end).map_err(ProviderError::Provider)?;
                    yield chunk(json!({}), Some(reason));
                    yield WireFrame::Text(json!({ "object": "chat.completion.chunk", "choices": [], "usage": usage(&end) }).to_string());
                    break;
                }
            }
        }
        yield WireFrame::Text("[DONE]".into());
    }
}

async fn whole_reply(mut round: Round) -> Result<Value, String> {
    let mut text = String::new();
    let reply = |message: Value, reason: &str, usage: Value| {
        json!({ "id": "acp", "object": "chat.completion", "created": 0, "model": "acp", "choices": [{ "index": 0, "message": message, "finish_reason": reason }], "usage": usage })
    };
    loop {
        match round.next().await? {
            Step::Text(more) => text.push_str(&more),
            Step::Alive => {}
            Step::Calls(calls) => {
                round.park();
                let message = json!({ "role": "assistant", "content": text, "tool_calls": tool_calls(&calls) });
                return Ok(reply(message, "tool_calls", Value::Null));
            }
            Step::End(end) => return Ok(reply(json!({ "role": "assistant", "content": text }), finish_reason(&end)?, usage(&end))),
        }
    }
}
