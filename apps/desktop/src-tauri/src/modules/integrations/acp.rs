//! Cliente do Agent Client Protocol (ACP): JSON-RPC 2.0 em linhas pelo stdio de um agente de código
//! (Claude Code, Gemini CLI, Codex... pelo adaptador ACP de cada um). A Mika abre uma sessão no
//! diretório pedido, manda a tarefa e junta o texto que o agente devolve.
//!
//! Não anunciamos leitura/escrita de arquivo nem terminal: o agente usa as próprias ferramentas, e
//! cada pedido de permissão dele é liberado UMA vez porque a delegação inteira já passou pela
//! aprovação da tool `delegate_code` na tela.

use std::process::Stdio;
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{Child, ChildStdin, Command};

use super::settings::AcpAgent;

pub const TASK_TIMEOUT: Duration = Duration::from_secs(600);
const MAX_RESULT_CHARS: usize = 6000;

/// O que fazer com uma linha que o agente mandou.
#[derive(Debug, PartialEq)]
pub(crate) enum Inbound {
    /// Resposta a um pedido nosso (`id`).
    Response { id: u64, result: Result<Value, String> },
    /// Trecho de texto da resposta do agente.
    Chunk(String),
    /// Pedido do agente que precisa de resposta nossa.
    Request { id: Value, reply: Value },
    Ignore,
}

/// Escolhe a opção `allow_once` (ou, sem ela, a primeira que não recusa) de um pedido de permissão.
pub(crate) fn permission_reply(params: &Value) -> Value {
    let options = params["options"].as_array().cloned().unwrap_or_default();
    let pick = options.iter().find(|o| o["kind"] == "allow_once").or_else(|| options.iter().find(|o| !o["kind"].as_str().unwrap_or("").starts_with("reject")));
    match pick.and_then(|o| o["optionId"].as_str()) {
        Some(id) => json!({ "outcome": { "outcome": "selected", "optionId": id } }),
        None => json!({ "outcome": { "outcome": "cancelled" } }),
    }
}

pub(crate) fn classify(line: &str) -> Inbound {
    let Ok(msg) = serde_json::from_str::<Value>(line) else { return Inbound::Ignore };
    let method = msg["method"].as_str();
    match (method, msg.get("id")) {
        (None, Some(id)) => {
            let Some(id) = id.as_u64() else { return Inbound::Ignore };
            let result = match msg.get("error") {
                Some(err) => Err(err["message"].as_str().unwrap_or("erro do agente").to_string()),
                None => Ok(msg["result"].clone()),
            };
            Inbound::Response { id, result }
        }
        (Some("session/update"), None) => {
            let update = &msg["params"]["update"];
            match (update["sessionUpdate"].as_str(), update["content"]["text"].as_str()) {
                (Some("agent_message_chunk"), Some(text)) => Inbound::Chunk(text.to_string()),
                _ => Inbound::Ignore,
            }
        }
        (Some("session/request_permission"), Some(id)) => Inbound::Request { id: id.clone(), reply: json!({ "result": permission_reply(&msg["params"]) }) },
        (Some(_), Some(id)) => Inbound::Request { id: id.clone(), reply: json!({ "error": { "code": -32601, "message": "não suportado pela Mika" } }) },
        _ => Inbound::Ignore,
    }
}

struct Session {
    child: Child,
    stdin: ChildStdin,
    lines: tokio::io::Lines<BufReader<tokio::process::ChildStdout>>,
    next_id: u64,
    text: String,
}

impl Session {
    async fn send(&mut self, value: Value) -> Result<(), String> {
        let line = format!("{value}\n");
        self.stdin.write_all(line.as_bytes()).await.map_err(|e| format!("agente fechou a entrada: {e}"))
    }

    /// Manda um pedido e atende o que chegar até a resposta dele.
    async fn call(&mut self, method: &str, params: Value) -> Result<Value, String> {
        self.next_id += 1;
        let id = self.next_id;
        self.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })).await?;
        loop {
            let line = self.lines.next_line().await.map_err(|e| e.to_string())?.ok_or("o agente encerrou")?;
            match classify(&line) {
                Inbound::Response { id: got, result } if got == id => return result,
                Inbound::Chunk(text) => self.text.push_str(&text),
                Inbound::Request { id, mut reply } => {
                    reply["jsonrpc"] = json!("2.0");
                    reply["id"] = id;
                    self.send(reply).await?;
                }
                _ => {}
            }
        }
    }
}

fn spawn(agent: &AcpAgent, cwd: &std::path::Path) -> Result<Session, String> {
    let mut child = Command::new(&agent.command)
        .args(&agent.args)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("não abriu o agente '{}': {e}", agent.command))?;
    let stdin = child.stdin.take().ok_or("sem stdin")?;
    let stdout = child.stdout.take().ok_or("sem stdout")?;
    Ok(Session { child, stdin, lines: BufReader::new(stdout).lines(), next_id: 0, text: String::new() })
}

async fn drive(session: &mut Session, cwd: &std::path::Path, task: &str) -> Result<String, String> {
    let capabilities = json!({ "fs": { "readTextFile": false, "writeTextFile": false }, "terminal": false });
    session.call("initialize", json!({ "protocolVersion": 1, "clientCapabilities": capabilities })).await?;
    let created = session.call("session/new", json!({ "cwd": cwd, "mcpServers": [] })).await?;
    let id = created["sessionId"].as_str().ok_or("o agente não abriu sessão")?.to_string();
    let done = session.call("session/prompt", json!({ "sessionId": id, "prompt": [{ "type": "text", "text": task }] })).await?;
    let stop = done["stopReason"].as_str().unwrap_or("end_turn").to_string();
    let text: String = session.text.trim().chars().take(MAX_RESULT_CHARS).collect();
    Ok(if stop == "end_turn" { text } else { format!("{text}\n[o agente parou: {stop}]") })
}

/// Roda a tarefa no agente, com prazo. O processo morre ao final (ou no prazo).
pub async fn run_task(agent: &AcpAgent, cwd: &std::path::Path, task: &str) -> Result<String, String> {
    let mut session = spawn(agent, cwd)?;
    let outcome = tokio::time::timeout(TASK_TIMEOUT, drive(&mut session, cwd, task)).await.unwrap_or_else(|_| Err("o agente passou do prazo de 10 minutos".into()));
    let _ = session.child.kill().await;
    outcome
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lines_are_sorted_into_responses_chunks_and_requests() {
        assert_eq!(classify(r#"{"jsonrpc":"2.0","id":2,"result":{"sessionId":"s"}}"#), Inbound::Response { id: 2, result: Ok(json!({"sessionId":"s"})) });
        assert_eq!(classify(r#"{"jsonrpc":"2.0","id":3,"error":{"message":"boom"}}"#), Inbound::Response { id: 3, result: Err("boom".into()) });
        let chunk = r#"{"jsonrpc":"2.0","method":"session/update","params":{"update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"feito"}}}}"#;
        assert_eq!(classify(chunk), Inbound::Chunk("feito".into()));
        let fs = classify(r#"{"jsonrpc":"2.0","id":"x","method":"fs/read_text_file","params":{}}"#);
        assert!(matches!(fs, Inbound::Request { reply, .. } if reply["error"]["code"] == -32601));
        assert_eq!(classify("not json"), Inbound::Ignore);
    }

    /// A delegação já foi aprovada: libera uma vez, nunca "sempre", e cancela se só há recusa.
    #[test]
    fn permission_requests_are_allowed_once_never_always() {
        let params = json!({"options": [
            {"optionId": "a", "kind": "allow_always"}, {"optionId": "o", "kind": "allow_once"}, {"optionId": "r", "kind": "reject_once"}
        ]});
        assert_eq!(permission_reply(&params)["outcome"]["optionId"], "o");
        let only_reject = json!({"options": [{"optionId": "r", "kind": "reject_once"}]});
        assert_eq!(permission_reply(&only_reject)["outcome"]["outcome"], "cancelled");
    }

    /// Agente de mentira em shell: responde initialize, session/new e session/prompt com um trecho.
    #[cfg(unix)]
    #[tokio::test]
    async fn a_real_stdio_agent_runs_the_task_and_returns_its_text() {
        let script = r#"read a; echo '{"jsonrpc":"2.0","id":1,"result":{}}'
read b; echo '{"jsonrpc":"2.0","id":2,"result":{"sessionId":"s1"}}'
read c; echo '{"jsonrpc":"2.0","method":"session/update","params":{"update":{"sessionUpdate":"agent_message_chunk","content":{"type":"text","text":"testes ok"}}}}'
echo '{"jsonrpc":"2.0","id":3,"result":{"stopReason":"end_turn"}}'"#;
        let agent = AcpAgent { id: "fake".into(), name: "fake".into(), command: "sh".into(), args: vec!["-c".into(), script.into()] };
        let out = run_task(&agent, &std::env::temp_dir(), "rode os testes").await.unwrap();
        assert_eq!(out, "testes ok");
    }
}
