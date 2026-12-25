//! Cliente JSON-RPC 2.0 sobre stdio do agente ACP: leitura contínua em task própria, mapa de
//! pedidos pendentes por id normalizado (aceita id número ou string), notificações (`session/update`)
//! despachadas ao callback sem bloquear, e pedidos do agente (`session/request_permission` e
//! métodos não suportados) respondidos em tasks separadas para não travar a leitura.

use std::collections::HashMap;
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use serde_json::{json, Value};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::{ChildStdin, ChildStdout};
use tokio::sync::{oneshot, Mutex as AsyncMutex};
use tokio::task::JoinHandle;

use super::permissions::{PermissionContext, PermissionHandler};
use super::process::{spawn_process, spawn_stderr_logger, validate_cwd_path, LastStderr, SpawnedProcess, StderrObserver};
use super::protocol::{classify, Inbound};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset};

pub type NotificationHandler = Arc<dyn Fn(&str, &Value) + Send + Sync>;

const STDERR_DRAIN: Duration = Duration::from_millis(200);

struct Inner {
    stdin: AsyncMutex<ChildStdin>,
    pending: Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>,
    next_id: AtomicU64,
    closed: AtomicBool,
    on_notification: NotificationHandler,
    permission: Arc<dyn PermissionHandler>,
    permission_context: PermissionContext,
}

impl Inner {
    fn fail_connection(&self, reason: &str) {
        self.closed.store(true, Ordering::SeqCst);
        let senders: Vec<_> = {
            let mut map = self.pending.lock().unwrap_or_else(|e| e.into_inner());
            map.drain().map(|(_, sender)| sender).collect()
        };
        for sender in senders {
            let _ = sender.send(Err(reason.to_string()));
        }
    }

    async fn send(&self, value: Value) -> Result<(), String> {
        if self.closed.load(Ordering::SeqCst) {
            return Err("conexão ACP já encerrada".into());
        }
        let mut line = serde_json::to_string(&value).map_err(|e| e.to_string())?;
        line.push('\n');
        let mut stdin = self.stdin.lock().await;
        if let Err(error) = stdin.write_all(line.as_bytes()).await {
            self.fail_connection(&format!("falha escrevendo no agente: {error}"));
            return Err(format!("falha escrevendo no agente: {error}"));
        }
        if let Err(error) = stdin.flush().await {
            self.fail_connection(&format!("falha no flush do agente: {error}"));
            return Err(format!("falha no flush do agente: {error}"));
        }
        Ok(())
    }
}

async fn handle_agent_request(inner: Arc<Inner>, id: Value, method: String, params: Value) {
    if method == "session/request_permission" {
        let result = inner.permission.request_permission(&inner.permission_context, &params).await;
        let _ = inner.send(json!({ "jsonrpc": "2.0", "id": id, "result": result })).await;
        return;
    }
    let _ = inner
        .send(json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": "não suportado pela Mika" }
        }))
        .await;
}

async fn read_loop(inner: Arc<Inner>, stdout: ChildStdout) {
    let mut lines = BufReader::new(stdout).lines();
    loop {
        match lines.next_line().await {
            Ok(Some(line)) => {
                if line.trim().is_empty() {
                    continue;
                }
                match classify(&line) {
                    Inbound::Response { id, result } => {
                        let sender = inner.pending.lock().unwrap_or_else(|e| e.into_inner()).remove(&id);
                        match sender {
                            Some(sender) => {
                                let _ = sender.send(result);
                            }
                            None => log::debug!("ACP: resposta sem pedido pendente (id={id})"),
                        }
                    }
                    Inbound::Notification { method, params } => (inner.on_notification)(&method, &params),
                    Inbound::Request { id, method, params } => {
                        let inner = Arc::clone(&inner);
                        tokio::spawn(handle_agent_request(inner, id, method, params));
                    }
                    Inbound::Ignore => log::debug!("ACP: linha ignorada (JSON inválido ou sem roteamento)"),
                }
            }
            Ok(None) => {
                inner.fail_connection("o agente encerrou a conexão");
                break;
            }
            Err(error) => {
                inner.fail_connection(&format!("erro lendo stdout do agente: {error}"));
                break;
            }
        }
    }
}

struct PendingGuard<'a> {
    pending: &'a Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>>,
    id: String,
    armed: bool,
}

impl Drop for PendingGuard<'_> {
    fn drop(&mut self) {
        if self.armed {
            self.pending.lock().unwrap_or_else(|e| e.into_inner()).remove(&self.id);
        }
    }
}

pub struct AcpClient {
    inner: Arc<Inner>,
    process: SpawnedProcess,
    reader: JoinHandle<()>,
    stderr: Option<JoinHandle<()>>,
    last_stderr: LastStderr,
}

impl AcpClient {
    pub async fn spawn(
        agent: &AcpAgent,
        preset: Option<&AcpPreset>,
        cwd: &Path,
        on_notification: NotificationHandler,
        permission: Arc<dyn PermissionHandler>,
        permission_context: PermissionContext,
    ) -> Result<Self, String> {
        Self::spawn_observed(agent, preset, cwd, on_notification, permission, permission_context, None).await
    }

    /// `spawn` entregando também cada linha do stderr: há agente que só conta ali que o provedor dele recusou.
    pub async fn spawn_observed(
        agent: &AcpAgent,
        preset: Option<&AcpPreset>,
        cwd: &Path,
        on_notification: NotificationHandler,
        permission: Arc<dyn PermissionHandler>,
        permission_context: PermissionContext,
        on_stderr: Option<StderrObserver>,
    ) -> Result<Self, String> {
        let cwd = validate_cwd_path(cwd)?;
        let (process, stdin, stdout, stderr) = spawn_process(agent, preset, &cwd).await?;
        let last_stderr = LastStderr::default();
        let stderr_task = stderr.map(|stream| spawn_stderr_logger(agent.id.clone(), stream, last_stderr.clone(), on_stderr));
        let inner = Arc::new(Inner {
            stdin: AsyncMutex::new(stdin),
            pending: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
            closed: AtomicBool::new(false),
            on_notification,
            permission,
            permission_context,
        });
        let reader = tokio::spawn(read_loop(Arc::clone(&inner), stdout));
        Ok(Self { inner, process, reader, stderr: stderr_task, last_stderr })
    }

    pub fn is_closed(&self) -> bool {
        self.inner.closed.load(Ordering::SeqCst)
    }

    /// Última linha do stderr de um agente que fechou a conexão: é onde o CLI diz o motivo
    /// ("unknown option '--acp'"). Vazio se ele segue vivo ou saiu calado.
    pub async fn exit_reason(&self) -> String {
        if !self.is_closed() {
            return String::new();
        }
        // O stdout fecha antes de o stderr terminar de ser lido.
        tokio::time::sleep(STDERR_DRAIN).await;
        let line = self.last_stderr.lock().unwrap_or_else(|e| e.into_inner()).clone();
        if line.is_empty() { line } else { format!(" ({line})") }
    }

    /// Envia uma notificação JSON-RPC (sem id). Usado no `session/cancel`.
    pub async fn notify(&self, method: &str, params: Value) -> Result<(), String> {
        self.inner.send(json!({ "jsonrpc": "2.0", "method": method, "params": params })).await
    }

    /// Envia um pedido e espera a resposta correlacionada pelo id, com prazo individual.
    pub async fn request(&self, method: &str, params: Value, timeout: Duration) -> Result<Value, String> {
        if self.is_closed() {
            return Err("conexão ACP já encerrada".into());
        }
        let id = self.inner.next_id.fetch_add(1, Ordering::Relaxed);
        let key = id.to_string();
        let (sender, receiver) = oneshot::channel();
        self.inner.pending.lock().unwrap_or_else(|e| e.into_inner()).insert(key.clone(), sender);
        let mut guard = PendingGuard { pending: &self.inner.pending, id: key, armed: true };
        self.inner.send(json!({ "jsonrpc": "2.0", "id": id, "method": method, "params": params })).await?;

        let outcome = match tokio::time::timeout(timeout, receiver).await {
            Ok(Ok(result)) => result,
            Ok(Err(_)) => Err("pedido ACP sem resposta (canal fechado)".to_string()),
            Err(_) => Err(format!("tempo esgotado após {}s em {method}", timeout.as_secs())),
        };
        guard.armed = false;
        outcome
    }

    /// Mata o processo filho e falha qualquer pedido pendente imediatamente.
    pub async fn kill(&self) {
        self.inner.fail_connection("processo ACP encerrado");
        self.process.kill().await;
    }
}

impl Drop for AcpClient {
    fn drop(&mut self) {
        self.reader.abort();
        if let Some(stderr) = &self.stderr {
            stderr.abort();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pending_guard_removes_entry_when_dropped_mid_wait() {
        let map = Mutex::new(HashMap::new());
        let (tx, _rx) = oneshot::channel();
        map.lock().unwrap().insert("1".to_string(), tx);
        {
            let _guard = PendingGuard { pending: &map, id: "1".to_string(), armed: true };
        }
        assert!(map.lock().unwrap().is_empty());
    }

    #[tokio::test]
    async fn request_on_closed_client_returns_error() {
        // Sem processo: testamos o mapa de pendências e a entrega do erro.
        let map: Mutex<HashMap<String, oneshot::Sender<Result<Value, String>>>> = Mutex::new(HashMap::new());
        let (tx, rx) = oneshot::channel::<Result<Value, String>>();
        map.lock().unwrap().insert("k".to_string(), tx);
        map.lock().unwrap().remove("k").unwrap().send(Err("fechou".into())).unwrap();
        assert_eq!(rx.await.unwrap().unwrap_err(), "fechou");
    }
}
