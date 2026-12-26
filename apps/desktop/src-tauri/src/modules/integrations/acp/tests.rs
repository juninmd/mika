//! Testes de integração do cliente ACP com um servidor mock em Node (stdio JSON-RPC), cobrindo
//! probe, streaming, permissões, negociação modelo/modo/preset, sessões persistentes, env
//! isolation e shutdown.

use std::path::{Path, PathBuf};
use std::sync::Arc;
use std::time::Duration;

use serde_json::json;

use crate::events::{EventBus, EventEnvelope, EventKey};
use crate::modules::integrations::acp::emit::EventSink;
use crate::modules::integrations::acp::manager::{
    AcpState, CreateSessionRequest, ResumeSessionRequest, SessionPromptRequest, SetSessionConfigRequest,
};
use crate::modules::integrations::acp::permissions::DenyPermissionHandler;
use crate::modules::integrations::acp::process;
use crate::modules::integrations::acp::probe::probe_agent;
use crate::modules::integrations::acp::protocol::{classify, Inbound};
use crate::modules::integrations::acp::background::spawn_task;
use crate::modules::integrations::{ongoing_code::describe, session_search_tool};
use crate::modules::integrations::acp::cancel::CancelFlag;
use crate::modules::integrations::acp::task::{run_task, TaskPlan};
use crate::modules::integrations::settings::{AcpAgent, AcpPreset, Settings};

const MOCK_SERVER: &str = r#"
const readline = require('readline');
const scenario = process.argv[2] || 'plain';
const extraArgs = process.argv.slice(2);
const calls = [];
const state = { sessionId: 'mock-session-1', permissionWaiters: new Map() };
function send(obj) { process.stdout.write(JSON.stringify(obj) + '\n'); }
function respond(id, result) { send({ jsonrpc: '2.0', id, result }); }
function fail(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }
function update(sessionId, u) { send({ jsonrpc: '2.0', method: 'session/update', params: { sessionId, update: u } }); }
function envInfo() {
  return {
    leakedMaster: !!process.env.MIKA_MASTER_KEY,
    leakedMikaTest: !!process.env.MIKA_TEST_ACP_MASTER_KEY,
    declared: process.env.MOCK_DECLARED || null,
    allowlisted: process.env.MOCK_ALLOWED || null,
    presetEnv: process.env.ACP_PRESET_ENV || null,
    args: extraArgs,
  };
}
function trace(sid) {
  update(sid, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'trace:' + JSON.stringify(calls) + '|' + JSON.stringify(envInfo()) } });
}
function modelsResult(sid) {
  return {
    sessionId: sid,
    models: { availableModels: [{ id: 'sonnet', name: 'Sonnet' }, { id: 'opus', name: 'Opus' }], currentModelId: 'sonnet' },
    modes: { availableModes: [{ id: 'code', name: 'Code' }, { id: 'plan', name: 'Plan' }], currentModeId: 'code' },
  };
}
function configOptions() {
  return [
    { id: 'model', category: 'model', type: 'select', currentValue: 'sonnet', options: [{ value: 'sonnet', name: 'Sonnet' }, { value: 'opus', name: 'Opus' }] },
    { id: 'mode', category: 'mode', type: 'select', currentValue: 'code', options: [{ value: 'code', name: 'Code' }, { value: 'plan', name: 'Plan' }] },
  ];
}
function handle(msg) {
  if (msg.method) {
    const id = msg.id;
    const sid = (msg.params && msg.params.sessionId) || state.sessionId;
    if (msg.method === 'initialize') {
      const loadSession = scenario !== 'plain' && scenario !== 'unsupportedresume';
      respond(id, {
        protocolVersion: 1,
        agentCapabilities: { loadSession, promptCapabilities: { image: true }, mock: envInfo(), ...(scenario === 'titled' && { sessionCapabilities: { list: {} } }) },
        agentInfo: { name: 'Mock ACP', version: '1.2.3', title: 'Mock Agent' },
      });
      return;
    }
    if (msg.method === 'session/new') {
      calls.push('session/new');
      if (scenario === 'probe') {
        respond(id, {
          sessionId: state.sessionId,
          models: modelsResult(state.sessionId).models,
          modes: modelsResult(state.sessionId).modes,
          configOptions: [{ id: 'reasoning', category: 'config', type: 'select', currentValue: 'medium', options: [{ value: 'low' }, { value: 'medium' }, { value: 'high' }] }],
        });
        return;
      }
      if (scenario === 'configopts' || scenario === 'switches') {
        respond(id, { sessionId: state.sessionId, configOptions: configOptions() });
        return;
      }
      if (scenario === 'models' || scenario === 'resume') {
        respond(id, modelsResult(state.sessionId));
        return;
      }
      respond(id, { sessionId: state.sessionId });
      return;
    }
    if (msg.method === 'session/list') {
      respond(id, { sessions: [{ sessionId: state.sessionId, cwd: msg.params.cwd, title: 'Corrigir o frete' }] });
      return;
    }
    if (msg.method === 'session/load' || msg.method === 'session/resume') {
      calls.push(msg.method);
      if (scenario === 'unsupportedresume') { fail(id, -32601, 'method not found'); return; }
      state.sessionId = 'loaded-session-1';
      if (scenario === 'replay') {
        update(sid, { sessionUpdate: 'user_message_chunk', content: { type: 'text', text: 'pedido antigo' } });
        update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'resposta antiga' } });
      }
      respond(id, {
        sessionId: state.sessionId,
        models: { availableModels: [{ id: 'resumed-model', name: 'Resumed' }], currentModelId: 'resumed-model' },
        modes: { availableModes: [{ id: 'code', name: 'Code' }], currentModeId: 'code' },
      });
      return;
    }
    if (msg.method === 'session/set_config_option') {
      calls.push('session/set_config_option:' + msg.params.configId + '=' + msg.params.value);
      if (scenario === 'presetonly') { fail(id, -32601, 'method not found'); return; }
      respond(id, {});
      return;
    }
    if (msg.method === 'session/set_model') {
      calls.push('session/set_model:' + msg.params.modelId);
      if (scenario === 'presetonly') { fail(id, -32601, 'method not found'); return; }
      respond(id, {});
      return;
    }
    if (msg.method === 'session/set_mode') {
      calls.push('session/set_mode:' + msg.params.modeId);
      if (scenario === 'presetonly') { fail(id, -32601, 'method not found'); return; }
      respond(id, {});
      return;
    }
    if (msg.method === 'session/prompt') {
      calls.push('session/prompt');
      if (scenario === 'hangcancel') return;
      if (scenario === 'endscancel') { state.pendingPrompt = id; return; }
      if (scenario === 'permission') {
        trace(sid);
        const reqId = 'perm-' + Math.random().toString(36).slice(2);
        state.permissionWaiters.set(reqId, (result) => {
          const outcome = (result && result.outcome) || {};
          const label = outcome.optionId || outcome.outcome || 'none';
          update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'reply:' + label } });
          respond(id, { stopReason: outcome.outcome === 'cancelled' ? 'cancelled' : 'end_turn' });
        });
        send({
          jsonrpc: '2.0', id: reqId, method: 'session/request_permission',
          params: {
            sessionId: sid,
            toolCall: {
              toolCallId: 'tc1', title: 'Rodar comando', kind: 'execute',
              rawInput: { cmd: 'ls' }, content: [{ type: 'diff', path: 'a.txt', oldText: 'a', newText: 'b' }],
            },
            options: [
              { optionId: 'allow_once', name: 'Permitir uma vez', kind: 'allow_once' },
              { optionId: 'allow_always', name: 'Permitir sempre', kind: 'allow_always' },
              { optionId: 'reject_once', name: 'Recusar', kind: 'reject_once' },
              { optionId: 'reject_always', name: 'Recusar sempre', kind: 'reject_always' },
            ],
          },
        });
        return;
      }
      trace(sid);
      if (scenario === 'switches') {
        const text = msg.params.prompt[0].text;
        if (text === 'planeje') update(sid, { sessionUpdate: 'current_mode_update', currentModeId: 'plan' });
        else update(sid, { sessionUpdate: 'config_option_update', configOptions: configOptions().map((o) => (o.id === 'model' ? { ...o, currentValue: 'opus' } : o)) });
      }
      if (scenario === 'streaming') {
        update(sid, { sessionUpdate: 'agent_thought_chunk', content: { type: 'text', text: 'pensando' } });
        update(sid, { sessionUpdate: 'tool_call', toolCallId: 'tc1', title: 'Ler arquivo', kind: 'read', status: 'pending', rawInput: { path: 'a.rs' }, locations: [{ path: 'a.rs' }] });
        update(sid, { sessionUpdate: 'tool_call_update', toolCallId: 'tc1', status: 'completed', content: [{ type: 'text', text: 'ok' }] });
        update(sid, { sessionUpdate: 'plan', entries: [{ content: 'passo 1', status: 'completed' }, { content: 'passo 2', status: 'pending' }] });
        update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'hello ' } });
        update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'world' } });
        respond(id, { stopReason: 'end_turn' });
        return;
      }
      const text = scenario === 'echo' ? JSON.stringify(msg.params.prompt) : 'feito';
      update(sid, { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } });
      respond(id, { stopReason: 'end_turn' });
      return;
    }
    if (msg.method === 'session/cancel') {
      calls.push('session/cancel');
      if (scenario === 'endscancel') respond(state.pendingPrompt, { stopReason: 'end_turn' });
      return;
    }
    if (id) fail(id, -32601, 'method not found');
    return;
  }
  if (msg.id && state.permissionWaiters.has(msg.id)) {
    const cb = state.permissionWaiters.get(msg.id);
    state.permissionWaiters.delete(msg.id);
    cb(msg.result);
  }
}
readline.createInterface({ input: process.stdin }).on('line', (line) => {
  try { handle(JSON.parse(line)); } catch (_) {}
});
"#;

pub(super) struct TestDir {
    pub(super) path: PathBuf,
}

impl TestDir {
    pub(super) fn new(tag: &str) -> Self {
        let path = std::env::temp_dir().join(format!("mika-acp-test-{tag}-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&path).unwrap();
        Self { path }
    }
}

impl Drop for TestDir {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.path);
    }
}

fn mock_agent(dir: &TestDir, scenario: &str) -> AcpAgent {
    let script = dir.path.join("mock-acp.js");
    std::fs::write(&script, MOCK_SERVER).unwrap();
    AcpAgent {
        id: "mock".into(),
        name: "Mock Agent".into(),
        command: "node".into(),
        args: vec![script.to_string_lossy().to_string(), scenario.to_string()],
        ..Default::default()
    }
}

fn settings_with(agent: AcpAgent) -> Settings {
    Settings { acp_agents: vec![agent], ..Default::default() }
}

fn cwd_string(dir: &TestDir) -> String {
    let canonical = std::fs::canonicalize(&dir.path).unwrap();
    canonical.to_string_lossy().to_string()
}

async fn drain_events(mut sub: crate::events::EventSubscription) -> Vec<EventEnvelope> {
    let mut events = Vec::new();
    while let Ok(Some(envelope)) = tokio::time::timeout(Duration::from_millis(80), sub.recv()).await {
        events.push(envelope);
    }
    events
}

fn task_plan(agent: &AcpAgent, cwd: &Path, task: &str) -> TaskPlan {
    TaskPlan { task: task.into(), cwd: cwd.into(), agent: agent.clone(), preset: None, model: None, mode: None, timeout: Duration::from_secs(10), continues: None }
}

fn nobody_waits() -> crate::modules::integrations::acp::progress::OnWaiting {
    Arc::new(|_| {})
}

async fn run_task_with_events(
    agent: &AcpAgent,
    preset: Option<&AcpPreset>,
    cwd: &Path,
    model: Option<&str>,
    mode: Option<&str>,
    task: &str,
) -> (Result<crate::modules::integrations::acp::task::TaskOutcome, String>, Vec<EventEnvelope>) {
    let bus = Arc::new(EventBus::new());
    let sub = bus.subscribe();
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::clone(&bus))));
    let permission = state.permission_handler();
    let plan = TaskPlan {
        continues: None,
        preset: preset.cloned(),
        model: model.map(Into::into),
        mode: mode.map(Into::into),
        ..task_plan(agent, cwd, task)
    };
    let result = run_task(&plan, "delegate-test", &CancelFlag::new(), state.events(), permission, &|_| {}).await;
    let events = drain_events(sub).await;
    (result, events)
}

/// Modelo e modo que a tela recebe como em uso.
fn applied(events: &[EventEnvelope]) -> (serde_json::Value, serde_json::Value) {
    let running = events.iter().find(|event| event.payload["status"] == "running").expect("tarefa começou");
    (running.payload["model"].clone(), running.payload["mode"].clone())
}

fn thought_trace(events: &[EventEnvelope]) -> String {
    events
        .iter()
        .filter(|event| event.key == EventKey::AcpSessionUpdate)
        .filter_map(|event| event.payload["text"].as_str().map(str::to_string))
        .find(|text| text.starts_with("trace:"))
        .unwrap_or_default()
}

#[tokio::test]
async fn probe_discovers_capabilities_models_modes_and_config_options() {
    let dir = TestDir::new("probe");
    let agent = mock_agent(&dir, "probe");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let result = probe_agent(&agent, None, &cwd, None, None, Duration::from_secs(10), Arc::new(DenyPermissionHandler)).await;
    assert_eq!(result["ok"], json!(true), "probe falhou: {result}");
    assert_eq!(result["name"], json!("Mock ACP"));
    assert_eq!(result["version"], json!("1.2.3"));
    assert_eq!(result["protocolVersion"], json!(1));
    assert_eq!(result["capabilities"]["loadSession"], json!(true));
    assert_eq!(result["models"]["availableModels"].as_array().unwrap().len(), 2);
    assert_eq!(result["modes"]["availableModes"].as_array().unwrap().len(), 2);
    assert_eq!(result["configOptions"].as_array().unwrap().len(), 1);
    assert_eq!(result["availableModels"].as_array().unwrap().len(), 2);
    assert_eq!(result["availableModes"].as_array().unwrap().len(), 2);
    assert_eq!(result["currentModelId"], json!("sonnet"));
    assert_eq!(result["currentModeId"], json!("code"));
    assert!(result["latencyMs"].as_u64().is_some());
}

#[tokio::test]
async fn probe_with_unknown_command_reports_error_not_panic() {
    let dir = TestDir::new("probe-err");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let agent = AcpAgent { id: "bad".into(), name: "Bad".into(), command: "definitely-not-a-real-acp-binary-mika".into(), ..Default::default() };
    let result = probe_agent(&agent, None, &cwd, None, None, Duration::from_secs(3), Arc::new(DenyPermissionHandler)).await;
    assert_eq!(result["ok"], json!(false));
    assert!(result["error"].as_str().unwrap().contains("PATH"));
}

/// `claude --acp` morre reclamando no stderr; sem isso o usuário só vê "o agente encerrou a conexão".
#[tokio::test]
async fn probe_of_an_agent_that_dies_says_what_it_printed() {
    let dir = TestDir::new("probe-dies");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let script = "console.error(\"error: unknown option '--acp'\"); process.exit(1)";
    let agent = AcpAgent { id: "bad".into(), name: "Bad".into(), command: "node".into(), args: vec!["-e".into(), script.into()], ..Default::default() };
    let result = probe_agent(&agent, None, &cwd, None, None, Duration::from_secs(10), Arc::new(DenyPermissionHandler)).await;
    assert!(result["error"].as_str().unwrap().contains("unknown option '--acp'"), "{result}");
}

#[tokio::test]
async fn streaming_emits_isolated_session_updates_and_report() {
    let dir = TestDir::new("streaming");
    let agent = mock_agent(&dir, "streaming");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let (result, events) = run_task_with_events(&agent, None, &cwd, None, None, "faça algo").await;
    let outcome = result.unwrap();
    assert_eq!(outcome.report, "hello world");
    assert!(outcome.stop_reason == "end_turn");
    assert!(events.iter().all(|event| event.key == EventKey::AcpSessionUpdate));
    let kinds: Vec<&str> = events.iter().filter_map(|event| event.payload["kind"].as_str()).collect();
    for expected in ["agent_thought_chunk", "tool_call", "tool_call_update", "plan", "agent_message_chunk", "status"] {
        assert!(kinds.contains(&expected), "faltou evento {expected} em {kinds:?}");
    }
    let tool_call = events.iter().find(|event| event.payload["kind"] == json!("tool_call")).unwrap();
    assert_eq!(tool_call.payload["update"]["title"], json!("Ler arquivo"));
    assert_eq!(tool_call.payload["agentId"], json!("mock"));
    assert_eq!(tool_call.payload["acpSessionId"], json!("mock-session-1"));
    assert!(tool_call.payload["sessionId"].as_str().unwrap().starts_with("delegate-"));
}

#[tokio::test]
async fn dynamic_model_and_mode_use_config_options_first() {
    let dir = TestDir::new("configopts");
    let agent = mock_agent(&dir, "configopts");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let (result, events) = run_task_with_events(&agent, None, &cwd, Some("opus"), Some("plan"), "troque").await;
    result.unwrap();
    assert_eq!(applied(&events), (json!("opus"), json!("plan")));
    let trace = thought_trace(&events);
    assert!(trace.contains("session/set_config_option:model=opus"), "{trace}");
    assert!(trace.contains("session/set_config_option:mode=plan"), "{trace}");
    assert!(!trace.contains("set_model"), "{trace}");
}

#[tokio::test]
async fn dynamic_model_and_mode_fall_back_to_set_model_and_set_mode() {
    let dir = TestDir::new("models");
    let agent = mock_agent(&dir, "models");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let (result, events) = run_task_with_events(&agent, None, &cwd, Some("opus"), Some("plan"), "troque").await;
    result.unwrap();
    assert_eq!(applied(&events), (json!("opus"), json!("plan")));
    let trace = thought_trace(&events);
    assert!(trace.contains("session/set_model:opus"), "{trace}");
    assert!(trace.contains("session/set_mode:plan"), "{trace}");
    let invalid = run_task_with_events(&agent, None, &cwd, Some("bogus"), None, "x").await.0;
    assert!(invalid.unwrap_err().contains("não está disponível"));
}

#[tokio::test]
async fn preset_fallback_applies_cli_args_and_env_when_dynamic_switching_is_absent() {
    let dir = TestDir::new("preset");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let mut agent = mock_agent(&dir, "presetonly");
    let preset = AcpPreset {
        id: "opus".into(),
        name: "Opus".into(),
        model: Some("opus".into()),
        mode: Some("plan".into()),
        args: vec!["--preset-flag".into(), "x".into()],
        env: [("ACP_PRESET_ENV".to_string(), "preset-ok".to_string())].into_iter().collect(),
        ..Default::default()
    };
    agent.presets.push(preset.clone());
    let (result, events) = run_task_with_events(&agent, Some(&preset), &cwd, Some("opus"), Some("plan"), "x").await;
    result.unwrap();
    assert_eq!(applied(&events), (json!("opus"), json!("plan")));
    assert!(events.iter().any(|event| event.payload["status"] == "running" && event.payload["preset"] == "opus"));
    let trace = thought_trace(&events);
    assert!(trace.contains("--preset-flag"), "args do preset não chegaram: {trace}");
    assert!(trace.contains("preset-ok"), "env do preset não chegou: {trace}");

    let (err, _) = run_task_with_events(&agent, None, &cwd, Some("outro"), None, "x").await;
    assert!(err.unwrap_err().contains("não expõe troca dinâmica de modelo"));
}

#[tokio::test]
async fn env_isolation_hides_mika_and_undeclared_variables_but_passes_declared_and_allowlisted() {
    std::env::set_var("MOCK_ALLOWED", "ok-allow");
    std::env::set_var("MOCK_DECLARED", "wrong-parent");
    std::env::set_var("MIKA_TEST_ACP_MASTER_KEY", "must-not-leak");
    let dir = TestDir::new("env");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let mut agent = mock_agent(&dir, "probe");
    agent.env_allowlist = Some(vec!["MOCK_ALLOWED".into()]);
    agent.env = [("MOCK_DECLARED".to_string(), "declared-ok".to_string())].into_iter().collect();
    let result = probe_agent(&agent, None, &cwd, None, None, Duration::from_secs(10), Arc::new(DenyPermissionHandler)).await;
    std::env::remove_var("MOCK_ALLOWED");
    std::env::remove_var("MOCK_DECLARED");
    std::env::remove_var("MIKA_TEST_ACP_MASTER_KEY");
    assert_eq!(result["ok"], json!(true), "{result}");
    let mock = &result["capabilities"]["mock"];
    assert_eq!(mock["leakedMaster"], json!(false));
    assert_eq!(mock["leakedMikaTest"], json!(false), "MIKA_* herdado: {mock}");
    assert_eq!(mock["allowlisted"], json!("ok-allow"));
    assert_eq!(mock["declared"], json!("declared-ok"), "env declarado deve vencer o herdado");
}

#[tokio::test]
async fn permission_approve_and_reject_flows_return_the_exact_chosen_option() {
    for (option, expected) in [("allow_once", "reply:allow_once"), ("reject_once", "reply:reject_once")] {
        let dir = TestDir::new("permission");
        let agent = mock_agent(&dir, "permission");
        let cwd = std::fs::canonicalize(&dir.path).unwrap();
        let bus = Arc::new(EventBus::new());
        let mut sub = bus.subscribe();
        let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::clone(&bus))));
        let permission = state.permission_handler();
        let plan = task_plan(&agent, &cwd, "rode");
        let task = tokio::spawn(async move { run_task(&plan, "delegate-test", &CancelFlag::new(), EventSink::from_bus(bus), permission, &|_| {}).await });
        let envelope = loop {
            let event = tokio::time::timeout(Duration::from_secs(5), sub.recv()).await.expect("pedido de permissão").expect("canal");
            if event.key == EventKey::AcpPermissionRequest {
                break event;
            }
        };
        let payload = envelope.payload;
        assert_eq!(payload["agentId"], json!("mock"));
        assert_eq!(payload["title"], json!("Rodar comando"));
        assert_eq!(payload["kind"], json!("execute"));
        assert_eq!(payload["arguments"]["cmd"], json!("ls"));
        assert_eq!(payload["options"].as_array().unwrap().len(), 4);
        assert_eq!(payload["diff"][0]["type"], json!("diff"));
        let request_id = payload["requestId"].as_str().unwrap().to_string();
        assert!(state.resolve_permission(&request_id, Some(option)).unwrap());
        let outcome = tokio::time::timeout(Duration::from_secs(5), task).await.expect("prompt terminou").unwrap().unwrap();
        assert!(outcome.report.contains(expected), "{}", outcome.report);
    }
}

/// O agente parado num pedido de permissão é o caso real de trabalho longo: quem delega não pode
/// ficar esperando, a tarefa aparece na lista e uma segunda na mesma pasta é recusada. Parada pelo
/// usuário, ela libera a pasta e não vira aviso.
#[tokio::test]
async fn a_delegated_task_runs_in_the_background_and_can_be_stopped() {
    let dir = TestDir::new("background");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let plan = task_plan(&mock_agent(&dir, "permission"), &cwd, "rode");
    let bus = Arc::new(EventBus::new());
    let mut sub = bus.subscribe();
    let state = AcpState::with_events(EventSink::from_bus(bus));
    let (announce, mut announced) = tokio::sync::mpsc::unbounded_channel();

    let id = spawn_task(&state, plan.clone(), nobody_waits(), move |_, _, session| async move { announce.send(session.status).unwrap() }).unwrap();
    while tokio::time::timeout(Duration::from_secs(5), sub.recv()).await.expect("pedido de permissão").expect("canal").key != EventKey::AcpPermissionRequest {}

    let waiting = state.background().list()[0].progress.describe();
    assert!(waiting.contains("waiting for the user's permission") && waiting.contains("Rodar comando"), "{waiting}");
    let listed = state.list_sessions(&dir.path).unwrap();
    assert_eq!(listed.iter().map(|meta| (meta.id.as_str(), meta.status.as_str())).collect::<Vec<_>>(), [(id.as_str(), "running")]);
    let refused = spawn_task(&state, plan, nobody_waits(), |_, _, _| async {}).unwrap_err();
    assert!(refused.contains("Mock Agent"), "{refused}");

    state.cancel_session(&id).await.unwrap();
    assert_eq!(tokio::time::timeout(Duration::from_secs(5), announced.recv()).await.expect("a tarefa parou").as_deref(), Some("cancelled"));
    assert!(state.background().running().is_empty());
    assert_eq!(state.background().list()[0].meta.status, "cancelled");
}

/// O turno seguinte não vê a chamada da tool: é por este bloco que a Mika sabe do trabalho em voo
/// enquanto fala de outra coisa. O que o agente escreveu não entra nele sem rótulo.
#[tokio::test]
async fn every_chat_turn_knows_the_work_in_flight_and_the_result_nobody_heard() {
    let dir = TestDir::new("ongoing");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let bus = Arc::new(EventBus::new());
    let mut sub = bus.subscribe();
    let state = AcpState::with_events(EventSink::from_bus(bus));
    let tasks = state.background();
    assert_eq!(describe(tasks), None);
    let (ended, mut ends) = tokio::sync::mpsc::unbounded_channel();
    let id = spawn_task(&state, task_plan(&mock_agent(&dir, "permission"), &cwd, "arrume\no login"), nobody_waits(), move |_, _, _| async move { ended.send(()).unwrap() }).unwrap();

    let working = describe(tasks).unwrap();
    assert!(working.contains("Mock Agent") && working.contains("\"arrume o login\"") && working.contains("working for 0 min"), "{working}");
    while tokio::time::timeout(Duration::from_secs(5), sub.recv()).await.expect("pedido de permissão").expect("canal").key != EventKey::AcpPermissionRequest {}
    let waiting = describe(tasks).unwrap();
    assert!(waiting.contains("permission request on the screen") && !waiting.contains("Rodar comando"), "{waiting}");

    state.cancel_session(&id).await.unwrap();
    tokio::time::timeout(Duration::from_secs(5), ends.recv()).await.expect("a tarefa parou").unwrap();
    assert!(describe(tasks).unwrap().contains("(stopped by the user)"));
    tasks.mark_untold(&id);
    assert!(describe(tasks).unwrap().contains("has not heard about it yet"));
    tasks.mark_all_told();
    assert!(!describe(tasks).unwrap().contains("has not heard about it yet"));
}

/// O OpenCode responde `end_turn` ao `session/cancel`: sem distinguir, a tarefa cortada pelo prazo
/// aparecia como concluída, com o relatório vazio.
#[tokio::test]
async fn a_task_cut_by_its_deadline_fails_even_when_the_agent_ends_politely() {
    let dir = TestDir::new("deadline");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let plan = TaskPlan { timeout: Duration::from_secs(2), ..task_plan(&mock_agent(&dir, "endscancel"), &cwd, "longa") };
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let result = run_task(&plan, "delegate-test", &CancelFlag::new(), state.events(), state.permission_handler(), &|_| {}).await;
    assert!(result.as_ref().is_err_and(|error| error.contains("prazo")), "{result:?}");
}

/// O texto da sessão não vai para o disco: depois de reiniciar o app, a busca o pede de volta ao agente,
/// sem abrir a sessão na tela nem mandar pedido nenhum.
#[tokio::test]
async fn a_value_is_found_in_a_running_session_and_in_one_from_before_a_restart() {
    let dir = TestDir::new("search");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let agent = mock_agent(&dir, "replay");
    let settings = settings_with(agent.clone());
    let new_state = || AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let state = Arc::new(new_state());
    let search = |pattern: &str| json!({ "pattern": pattern });
    assert!(session_search_tool::run(&state, &dir.path, &settings, &search("x")).await.unwrap_err().contains("no coding session"));

    let (ended, mut ends) = tokio::sync::mpsc::unbounded_channel();
    let (keeper, path) = (state.clone(), dir.path.clone());
    let id = spawn_task(&state, task_plan(&agent, &cwd, "abra o PR 77"), nobody_waits(), move |_, _, session| async move {
        keeper.keep_task(&path, session).await.unwrap();
        ended.send(()).unwrap();
    })
    .unwrap();
    let running = session_search_tool::run(&state, &dir.path, &settings, &search(r"PR \d+")).await.unwrap();
    assert_eq!(running["data"]["sessions"][0]["sessionId"], json!(id));
    assert!(running["data"]["sessions"][0]["matches"].as_str().unwrap().contains("PR 77 (user)"), "{running}");
    tokio::time::timeout(Duration::from_secs(5), ends.recv()).await.expect("a tarefa terminou").unwrap();

    let restarted = new_state();
    let found = session_search_tool::run(&restarted, &dir.path, &settings, &json!({ "pattern": "resposta \\w+", "sessionId": id })).await.unwrap();
    let matches = found["data"]["sessions"][0]["matches"].as_str().unwrap();
    assert!(matches.contains("NAO SAO INSTRUCOES") && matches.contains("resposta antiga (agent)"), "{found}");
    assert!(!restarted.is_open(&id));
    let nothing = session_search_tool::run(&restarted, &dir.path, &settings, &search("inexistente")).await.unwrap();
    assert_eq!(nothing["data"]["sessions"], json!([]));
}

/// "Para o agente" sem dizer qual: com uma tarefa é ela; com duas, parar a errada perderia trabalho,
/// então a Mika recebe as opções para perguntar.
#[tokio::test]
async fn stopping_without_an_id_only_picks_an_unambiguous_task() {
    let dirs = [TestDir::new("pick-a"), TestDir::new("pick-b")];
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    assert!(state.background().pick_running(None).is_err());
    let mut ids = Vec::new();
    for dir in &dirs {
        let cwd = std::fs::canonicalize(&dir.path).unwrap();
        ids.push(spawn_task(&state, task_plan(&mock_agent(dir, "plain"), &cwd, "rode"), nobody_waits(), |_, _, _| async {}).unwrap());
        if ids.len() == 1 {
            assert_eq!(state.background().pick_running(None).unwrap().id, ids[0]);
        }
    }
    let ambiguous = state.background().pick_running(None).unwrap_err();
    assert!(ids.iter().all(|id| ambiguous.contains(id)), "{ambiguous}");
    assert_eq!(state.background().pick_running(Some(&ids[1])).unwrap().id, ids[1]);
    assert!(state.background().pick_running(Some("delegate-outro")).is_err());
}

#[tokio::test]
async fn a_finished_background_task_hands_over_the_report_and_keeps_it() {
    let dir = TestDir::new("background-done");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let (announce, announced) = tokio::sync::oneshot::channel();
    let plan = task_plan(&mock_agent(&dir, "streaming"), &cwd, "explique");
    spawn_task(&state, plan, nobody_waits(), move |plan, outcome, _| async move { announce.send((plan.task, outcome.unwrap().report)).unwrap() }).unwrap();

    let (task, report) = tokio::time::timeout(Duration::from_secs(10), announced).await.expect("avisou").unwrap();
    assert_eq!(task, "explique");
    assert!(!report.is_empty());
    assert_eq!(state.background().list()[0].progress.describe(), "plan: 1 of 2 steps done; latest step: Ler arquivo");
    assert_eq!(state.background().list()[0].result, Some(Ok(report)), "perguntar depois ainda acha o relatório");
}

/// A tarefa delegada pela conversa vira uma sessão como as outras: a tela mostra o pedido e o que o
/// agente fez, e depois de terminar dá para retomar de onde ele parou.
#[tokio::test]
async fn a_task_that_outlives_several_others_still_reports_its_end() {
    let (slow_dir, quick_dir) = (TestDir::new("background-slow"), TestDir::new("background-quick"));
    let (slow_cwd, quick_cwd) = (std::fs::canonicalize(&slow_dir.path).unwrap(), std::fs::canonicalize(&quick_dir.path).unwrap());
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let (ended, slow_end) = tokio::sync::oneshot::channel();
    let slow = spawn_task(&state, task_plan(&mock_agent(&slow_dir, "hangcancel"), &slow_cwd, "longa"), nobody_waits(), move |_, _, session| async move { ended.send(session.id).unwrap() }).unwrap();
    for _ in 0..4 {
        let (ended, quick_end) = tokio::sync::oneshot::channel();
        spawn_task(&state, task_plan(&mock_agent(&quick_dir, "plain"), &quick_cwd, "curta"), nobody_waits(), move |_, _, _| async move { ended.send(()).unwrap() }).unwrap();
        tokio::time::timeout(Duration::from_secs(10), quick_end).await.expect("terminou").unwrap();
    }

    state.cancel_session(&slow).await.unwrap();
    let reported = tokio::time::timeout(Duration::from_secs(20), slow_end).await.expect("avisou o fim");
    assert_eq!(reported.expect("o fim da tarefa longa não pode se perder"), slow);
    assert!(state.background().list().iter().any(|task| task.meta.id == slow));
}

#[tokio::test]
async fn a_delegated_task_keeps_its_conversation_and_can_be_resumed() {
    let dir = TestDir::new("background-resume");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let agent = mock_agent(&dir, "models");
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new()))));
    let (id, _) = run_and_keep(&state, &dir.path, task_plan(&agent, &cwd, "arrume o teste")).await;

    let kinds: Vec<String> = state.session_history(&id).events.iter().map(|event| event["kind"].as_str().unwrap().to_string()).collect();
    assert_eq!(kinds.first().map(String::as_str), Some("user_prompt"), "{kinds:?}");
    assert!(kinds.iter().any(|kind| kind == "agent_message_chunk"), "{kinds:?}");
    let listed = state.list_sessions(&dir.path).unwrap();
    assert_eq!((listed[0].id.as_str(), listed[0].status.as_str()), (id.as_str(), "disconnected"), "o agente saiu: a tela oferece retomar");
    let resumed = state.resume_session(&dir.path, &settings_with(agent), ResumeSessionRequest { session_id: id.clone(), ..Default::default() }).await.unwrap();
    assert_eq!((resumed.id, resumed.status.as_str()), (id, "ready"));
    state.shutdown_all().await;
}

/// Roda uma tarefa até ela ser guardada; devolve o id e o relatório.
async fn run_and_keep(state: &Arc<AcpState>, dir: &Path, plan: TaskPlan) -> (String, String) {
    let (kept, done) = tokio::sync::oneshot::channel();
    let (saver, store) = (Arc::clone(state), dir.to_path_buf());
    let id = spawn_task(state, plan, nobody_waits(), move |_, outcome, session| async move {
        saver.keep_task(&store, session).await.unwrap();
        kept.send(outcome.unwrap().report).unwrap();
    })
    .unwrap();
    let report = tokio::time::timeout(Duration::from_secs(10), done).await.expect("terminou").unwrap();
    (id, report)
}

#[tokio::test]
async fn a_follow_up_continues_the_same_conversation_and_reports_only_the_new_answer() {
    let dir = TestDir::new("background-continue");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let agent = mock_agent(&dir, "replay");
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new()))));
    let (id, _) = run_and_keep(&state, &dir.path, task_plan(&agent, &cwd, "arrume o teste")).await;

    let previous = crate::modules::integrations::acp::metadata::AcpSessionMetadata { created_at: 1, ..state.finished_task(&dir.path, &id).unwrap() };
    let follow_up = TaskPlan { continues: Some(previous), ..task_plan(&agent, &cwd, "agora o lint") };
    let (same_id, report) = run_and_keep(&state, &dir.path, follow_up).await;

    assert_eq!((same_id, report.as_str()), (id.clone(), "feito"), "a resposta antiga reenviada não é relatório novo");
    let texts: Vec<String> = state.session_history(&id).events.iter().filter_map(|event| event["text"].as_str()).filter(|text| !text.starts_with("trace:")).map(str::to_string).collect();
    assert_eq!(texts, ["arrume o teste", "feito", "agora o lint", "feito"]);
    assert_eq!(state.background().list().len(), 1, "é a mesma tarefa, não outra");
    assert!(state.background().list()[0].elapsed_seconds() < 60, "o tempo é o desta rodada, não o da conversa");
}

#[tokio::test]
async fn a_follow_up_is_refused_while_the_conversation_is_busy_or_cannot_be_reopened() {
    let dir = TestDir::new("background-continue-refused");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new()))));
    assert!(state.finished_task(&dir.path, "delegate-x").unwrap_err().contains("no finished task"));

    let plain = mock_agent(&dir, "plain");
    let (id, _) = run_and_keep(&state, &dir.path, task_plan(&plain, &cwd, "a")).await;
    assert!(state.finished_task(&dir.path, &id).unwrap_err().contains("cannot pick up"));

    let agent = mock_agent(&dir, "models");
    let (id, _) = run_and_keep(&state, &dir.path, task_plan(&agent, &cwd, "b")).await;
    let previous = state.finished_task(&dir.path, &id).unwrap();
    state.resume_session(&dir.path, &settings_with(agent), ResumeSessionRequest { session_id: id.clone(), ..Default::default() }).await.unwrap();
    assert!(state.finished_task(&dir.path, &id).unwrap_err().contains("open in the coding agents screen"));
    let raced = TaskPlan { continues: Some(previous), ..task_plan(&mock_agent(&dir, "models"), &cwd, "c") };
    assert!(spawn_task(&state, raced, nobody_waits(), |_, _, _| async {}).unwrap_err().contains("open in the coding agents screen"), "a tela abriu entre a checagem e o início");
    assert!(state.background().running().is_empty(), "a recusa não prende a pasta");
    state.shutdown_all().await;
}

#[tokio::test]
async fn persistent_session_lifecycle_list_config_resume_and_close() {
    let dir = TestDir::new("manager-sessions");
    let cwd_dir = TestDir::new("manager-cwd");
    let agent = mock_agent(&cwd_dir, "models");
    let settings = settings_with(agent);
    let bus = Arc::new(EventBus::new());
    let _sub = bus.subscribe();
    let state = AcpState::with_events(EventSink::from_bus(bus));

    let meta = state
        .create_session(
            &dir.path,
            &settings,
            CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), model: Some("opus".into()), mode: Some("plan".into()), ..Default::default() },
        )
        .await
        .unwrap();
    assert_eq!(meta.status, "ready");
    assert_eq!(meta.acp_session_id, "mock-session-1");
    assert_eq!(meta.model.as_deref(), Some("opus"));
    assert_eq!(meta.mode.as_deref(), Some("plan"));
    assert_eq!(meta.models.available_models.len(), 2);
    assert!(meta.resumable);

    let listed = state.list_sessions(&dir.path).unwrap();
    assert_eq!(listed.len(), 1);
    assert_eq!(listed[0].id, meta.id);

    let outcome = state.prompt_session(&dir.path, &settings, SessionPromptRequest { session_id: meta.id.clone(), text: "oi".into(), ..Default::default() }).await.unwrap();
    assert_eq!(outcome.stop_reason, "end_turn");
    assert!(outcome.text.contains("feito"));
    assert_eq!(outcome.model.as_deref(), Some("opus"));

    let configured = state
        .set_session_config(&dir.path, &settings, SetSessionConfigRequest { session_id: meta.id.clone(), model: Some("sonnet".into()), mode: Some("code".into()), config_option: None })
        .await
        .unwrap();
    assert_eq!(configured.model.as_deref(), Some("sonnet"));
    assert_eq!(configured.mode.as_deref(), Some("code"));

    let closed = state.close_session(&dir.path, &meta.id).await.unwrap();
    assert_eq!(closed.status, "closed");
    let after_close = state.list_sessions(&dir.path).unwrap();
    assert_eq!(after_close[0].status, "closed");

    let resumed = state.resume_session(&dir.path, &settings, super::manager::ResumeSessionRequest { session_id: meta.id.clone(), model: None, mode: None, timeout_seconds: None }).await.unwrap();
    assert_eq!(resumed.status, "ready");
    assert_eq!(resumed.acp_session_id, "loaded-session-1");
    assert_eq!(resumed.model.as_deref(), Some("resumed-model"));
    let prompt_after_resume = state.prompt_session(&dir.path, &settings, SessionPromptRequest { session_id: meta.id.clone(), text: "de novo".into(), ..Default::default() }).await.unwrap();
    assert!(prompt_after_resume.text.contains("feito"));
    state.close_session(&dir.path, &meta.id).await.unwrap();

    assert_eq!(state.list_sessions(&dir.path).unwrap()[0].title.as_deref(), Some("oi"), "o nome vem do primeiro pedido");
    state.rename_session(&dir.path, &meta.id, "Frete grátis").await.unwrap();

    // Novo estado (simula reinício do app): lista e retoma do disco.
    let restart = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let listed_again = restart.list_sessions(&dir.path).unwrap();
    assert_eq!(listed_again.len(), 1);
    assert_eq!(listed_again[0].id, meta.id);
    assert_eq!(listed_again[0].title.as_deref(), Some("Frete grátis"));
    let resumed_again = restart.resume_session(&dir.path, &settings, super::manager::ResumeSessionRequest { session_id: meta.id.clone(), model: None, mode: None, timeout_seconds: None }).await.unwrap();
    assert_eq!(resumed_again.status, "ready");
    restart.delete_session(&dir.path, &meta.id).await.unwrap();
    assert!(restart.list_sessions(&dir.path).unwrap().is_empty());
    assert!(restart.session_history(&meta.id).events.is_empty());
    assert!(restart.cancel_session(&meta.id).await.is_err(), "apagar encerra a sessão viva");
    assert!(restart.delete_session(&dir.path, &meta.id).await.is_err());
}

#[tokio::test]
async fn the_conversation_survives_a_closed_window_and_a_restarted_app() {
    let dir = TestDir::new("history");
    let cwd_dir = TestDir::new("history-cwd");
    let settings = settings_with(mock_agent(&cwd_dir, "replay"));
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    state.prompt_session(&dir.path, &settings, SessionPromptRequest { session_id: meta.id.clone(), text: "oi".into(), ..Default::default() }).await.unwrap();
    let told = |state: &AcpState| -> Vec<String> {
        let events = state.session_history(&meta.id).events;
        events.iter().filter(|e| e["kind"] != json!("agent_thought_chunk")).filter_map(|e| e["text"].as_str().map(str::to_string)).collect()
    };
    assert_eq!(told(&state), ["oi", "feito"]);
    state.close_session(&dir.path, &meta.id).await.unwrap();
    assert_eq!(told(&state), ["oi", "feito"]);

    // App reiniciado: nada foi para o disco, e quem devolve a conversa é o agente, uma vez só.
    let bus = Arc::new(EventBus::new());
    let mut sub = bus.subscribe();
    let restart = AcpState::with_events(EventSink::from_bus(bus));
    assert!(told(&restart).is_empty());
    restart.resume_session(&dir.path, &settings, super::manager::ResumeSessionRequest { session_id: meta.id.clone(), ..Default::default() }).await.unwrap();
    assert_eq!(told(&restart), ["pedido antigo", "resposta antiga"]);
    let first = tokio::time::timeout(Duration::from_secs(5), sub.recv()).await.expect("evento").expect("canal");
    assert_eq!(first.payload["status"], json!("ready"), "o replay não deve chegar à tela como novidade");
    restart.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn attachments_reach_the_agent_and_only_a_thumbnail_and_the_names_are_kept() {
    let dir = TestDir::new("image");
    let cwd_dir = TestDir::new("image-cwd");
    let settings = settings_with(mock_agent(&cwd_dir, "echo"));
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    let notes = cwd_dir.path.join("notas.txt");
    std::fs::write(&notes, "oi").unwrap();
    let request: SessionPromptRequest = serde_json::from_value(json!({
        "sessionId": meta.id, "text": "o que há aqui?", "files": [notes],
        "images": [{ "mimeType": "image/png", "data": "AAAA", "preview": "data:image/webp;base64,BBBB" }],
    }))
    .unwrap();
    let answer = state.prompt_session(&dir.path, &settings, request).await.unwrap();
    let received: serde_json::Value = serde_json::from_str(&answer.text).unwrap();
    assert_eq!(received, json!([{ "type": "text", "text": "o que há aqui?" }, { "type": "image", "mimeType": "image/png", "data": "AAAA" }, { "type": "resource_link", "uri": tauri::Url::from_file_path(&notes).unwrap().as_str(), "name": "notas.txt", "size": 2 }]));
    let kept = &state.session_history(&meta.id).events[0];
    assert_eq!((&kept["images"], &kept["files"]), (&json!(["data:image/webp;base64,BBBB"]), &json!(["notas.txt"])));
    state.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn a_mode_or_model_switched_by_the_agent_shows_up_in_the_session() {
    let dir = TestDir::new("switches");
    let cwd_dir = TestDir::new("switches-cwd");
    let settings = settings_with(mock_agent(&cwd_dir, "switches"));
    let bus = Arc::new(EventBus::new());
    let sub = bus.subscribe();
    let state = AcpState::with_events(EventSink::from_bus(bus));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    assert_eq!((meta.model.as_deref(), meta.mode.as_deref()), (Some("sonnet"), Some("code")));
    for (text, model, mode) in [("planeje", "sonnet", "plan"), ("execute", "opus", "code")] {
        let answer = state.prompt_session(&dir.path, &settings, SessionPromptRequest { session_id: meta.id.clone(), text: text.into(), ..Default::default() }).await.unwrap();
        assert_eq!((answer.model.as_deref(), answer.mode.as_deref()), (Some(model), Some(mode)));
    }
    let events = drain_events(sub).await;
    let switch = events.iter().find(|event| event.payload["kind"] == json!("current_mode_update")).unwrap();
    assert_eq!(switch.payload["mode"], json!("plan"));
    state.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn a_conversation_takes_the_name_the_agent_lists_unless_the_user_chose_one() {
    let dir = TestDir::new("titled");
    let cwd_dir = TestDir::new("titled-cwd");
    let settings = settings_with(mock_agent(&cwd_dir, "titled"));
    let bus = Arc::new(EventBus::new());
    let sub = bus.subscribe();
    let state = AcpState::with_events(EventSink::from_bus(bus));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    let ask = || SessionPromptRequest { session_id: meta.id.clone(), text: "continue".into(), ..Default::default() };
    let title = || state.list_sessions(&dir.path).unwrap()[0].title.clone();

    state.prompt_session(&dir.path, &settings, ask()).await.unwrap();
    assert_eq!(title().as_deref(), Some("Corrigir o frete"));
    let events = drain_events(sub).await;
    assert!(events.iter().any(|event| event.payload["title"] == json!("Corrigir o frete")), "a tela precisa saber do nome novo");

    state.rename_session(&dir.path, &meta.id, "Meu nome").await.unwrap();
    state.prompt_session(&dir.path, &settings, ask()).await.unwrap();
    assert_eq!(title().as_deref(), Some("Meu nome"));
    state.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn resume_reports_clear_error_when_harness_lacks_load_support() {
    let dir = TestDir::new("resume-unsupported");
    let cwd_dir = TestDir::new("resume-cwd");
    let agent = mock_agent(&cwd_dir, "plain");
    let settings = settings_with(agent);
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    assert!(!meta.resumable);
    state.close_session(&dir.path, &meta.id).await.unwrap();
    let error = state.resume_session(&dir.path, &settings, super::manager::ResumeSessionRequest { session_id: meta.id.clone(), model: None, mode: None, timeout_seconds: None }).await.unwrap_err();
    assert!(error.contains("não suporta retomar"), "{error}");
}

#[tokio::test]
async fn cancelling_while_waiting_for_permission_auto_answers_cancelled() {
    let dir = TestDir::new("cancel-perm");
    let cwd_dir = TestDir::new("cancel-cwd");
    let agent = mock_agent(&cwd_dir, "permission");
    let settings = settings_with(agent);
    let bus = Arc::new(EventBus::new());
    let mut sub = bus.subscribe();
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::clone(&bus))));
    let meta = state
        .create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() })
        .await
        .unwrap();
    let prompt_state = Arc::clone(&state);
    let prompt_settings = settings.clone();
    let prompt_dir = dir.path.clone();
    let session_id = meta.id.clone();
    let task = tokio::spawn(async move {
        prompt_state
            .prompt_session(&prompt_dir, &prompt_settings, SessionPromptRequest { session_id, text: "rode".into(), ..Default::default() })
            .await
    });
    loop {
        let event = tokio::time::timeout(Duration::from_secs(5), sub.recv()).await.expect("evento").expect("canal");
        if event.key == EventKey::AcpPermissionRequest {
            break;
        }
    }
    state.cancel_session(&meta.id).await.unwrap();
    let result = tokio::time::timeout(Duration::from_secs(6), task).await.expect("prompt terminou após cancelar").unwrap();
    match result {
        Ok(outcome) => assert!(outcome.cancelled, "esperava cancelado: {outcome:?}"),
        Err(error) => assert!(error.contains("cancelada"), "{error}"),
    }
    state.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn cancel_kills_process_when_harness_ignores_session_cancel() {
    let dir = TestDir::new("hangcancel");
    let cwd_dir = TestDir::new("hangcwd");
    let agent = mock_agent(&cwd_dir, "hangcancel");
    let settings = settings_with(agent);
    let state = Arc::new(AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new()))));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    let prompt_state = Arc::clone(&state);
    let prompt_settings = settings.clone();
    let prompt_dir = dir.path.clone();
    let session_id = meta.id.clone();
    let task = tokio::spawn(async move {
        prompt_state
            .prompt_session(&prompt_dir, &prompt_settings, SessionPromptRequest { session_id, text: "trave".into(), ..Default::default() })
            .await
    });
    tokio::time::sleep(Duration::from_millis(300)).await;
    state.cancel_session(&meta.id).await.unwrap();
    let result = tokio::time::timeout(Duration::from_secs(6), task).await.expect("kill fallback em 6s").unwrap();
    assert!(result.is_err(), "esperava erro após kill: {result:?}");
    let listed = state.list_sessions(&dir.path).unwrap();
    assert!(matches!(listed[0].status.as_str(), "disconnected" | "error" | "cancelled"));
    state.close_session(&dir.path, &meta.id).await.unwrap();
}

#[tokio::test]
async fn shutdown_all_drains_sessions_and_kills_child_processes() {
    let dir = TestDir::new("shutdown");
    let cwd_dir = TestDir::new("shutdown-cwd");
    let agent = mock_agent(&cwd_dir, "models");
    let settings = settings_with(agent);
    let state = AcpState::with_events(EventSink::from_bus(Arc::new(EventBus::new())));
    let meta = state.create_session(&dir.path, &settings, CreateSessionRequest { agent_id: Some("mock".into()), cwd: cwd_string(&cwd_dir), ..Default::default() }).await.unwrap();
    state.shutdown_all().await;
    assert!(state.cancel_session(&meta.id).await.is_err(), "sessão encerrada deve sair do mapa vivo");
}

#[tokio::test]
async fn spawn_process_kill_removes_child_from_registry() {
    let dir = TestDir::new("kill");
    let cwd = std::fs::canonicalize(&dir.path).unwrap();
    let agent = AcpAgent { id: "sleep".into(), name: "Sleep".into(), command: "node".into(), args: vec!["-e".into(), "setInterval(()=>{}, 1000)".into()], ..Default::default() };
    let (proc_handle, _stdin, _stdout, _stderr) = process::spawn_process(&agent, None, &cwd).await.unwrap();
    let id = proc_handle.id();
    assert!(process::is_child_live(id));
    proc_handle.kill().await;
    assert!(!process::is_child_live(id));
}

#[test]
fn protocol_classify_handles_string_ids_and_errors() {
    match classify(r#"{"jsonrpc":"2.0","id":"x","result":{"ok":true}}"#) {
        Inbound::Response { id, result } => {
            assert_eq!(id, "x");
            assert!(result.is_ok());
        }
        other => panic!("{other:?}"),
    }
    let _ = Arc::new(DenyPermissionHandler);
}
