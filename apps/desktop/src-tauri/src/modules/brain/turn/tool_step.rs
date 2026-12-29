//! As tool calls de UMA rodada do turno: executa cada uma pelo registro compartilhado (leituras
//! vizinhas ao mesmo tempo, o resto uma de cada vez),
//! alimenta o `failure_tracker` e devolve o que volta para o modelo (chamadas + resultados).

use std::collections::HashMap;
use std::time::Duration;

use futures::StreamExt;
use rig_core::message::{AssistantContent, ToolCall, ToolResultContent, UserContent};
use serde_json::Value;

use super::tool_catalog::{LazyCatalog, CATALOG_TOOL};
use super::plugin_tools::{self, Ran};
use super::{failure_tracker, llm_gate, TurnAbortSignal, TurnError, TurnEvent, TurnObserver};

/// Teto de UMA tool call: o mesmo de [`llm_gate::BACKGROUND_TIMEOUT`], porque tools como `content`
/// pedem texto ao LLM no meio do turno. Sem teto, uma tool travada (rede, processo filho, MCP) deixava
/// o turno — e o HUD "pensando" — presos para sempre.
pub(super) const TOOL_CALL_TIMEOUT: Duration = llm_gate::BACKGROUND_TIMEOUT;

const TIMED_OUT: &str = "timeout:";

/// Calls one round may run. `llm.maxToolSteps` caps the ROUNDS; without this a small model asking for
/// 40 tools at once ran all 40. The skipped ones are answered, so the model can ask again next round.
const MAX_CALLS_PER_STEP: usize = 8;

/// Reads at the same time: a burst of searches from one address gets the search engine's robot check.
const MAX_PARALLEL_READS: usize = 4;

pub(super) struct ToolStep {
    /// The calls as the model made them, still to be answered. The answers come in the same order.
    asked: std::vec::IntoIter<ToolCall>,
    pub(super) calls: Vec<AssistantContent>,
    pub(super) results: Vec<UserContent>,
    pub(super) executed: Vec<String>,
    /// O que os plugins juntaram aos resultados (`PostToolUse`), na ordem das chamadas.
    pub(super) contexts: Vec<String>,
    /// Something was done, or may still be: a tool that ran out of time can go on by itself.
    pub(super) acted: bool,
}

/// O que muda durante o turno e as calls consultam.
pub(super) struct TurnState<'a> {
    pub(super) catalog: &'a LazyCatalog,
    /// O resultado de cada chamada idêntica que já deu certo: o modelo chamando `launch` de novo abria
    /// duas calculadoras — a repetição responde com o resultado anterior em vez de repetir o efeito.
    pub(super) succeeded: &'a mut HashMap<String, Value>,
}

/// Runs the calls in the order the model asked. Neighbouring reads run at the same time ([`batches`]).
pub(super) async fn run(
    tool_calls: &[ToolCall],
    offered: &[String],
    mut state: TurnState<'_>,
    abort: &TurnAbortSignal,
    observer: &dyn TurnObserver,
    limit: Duration,
) -> Result<ToolStep, TurnError> {
    let mut step = ToolStep { asked: tool_calls.to_vec().into_iter(), calls: Vec::new(), results: Vec::new(), executed: Vec::new(), contexts: Vec::new(), acted: false };
    let (to_run, skipped) = tool_calls.split_at(tool_calls.len().min(MAX_CALLS_PER_STEP));
    let to_run: Vec<ToolCall> = to_run.iter().map(|call| repaired(state.catalog.resolve(call))).collect();
    for batch in batches(&to_run) {
        run_batch(batch, offered, &mut state, abort, observer, limit, &mut step).await?;
    }
    if !skipped.is_empty() {
        log::warn!("turno: o modelo pediu {} tools numa rodada, só as {MAX_CALLS_PER_STEP} primeiras rodam", tool_calls.len());
    }
    for _ in skipped {
        let answer = format!("Not run: at most {MAX_CALLS_PER_STEP} tool calls per round. Call it again in the next round only if it is still needed.");
        step.answer(ToolResultContent::text(answer));
    }
    Ok(step)
}

impl ToolStep {
    fn answer(&mut self, content: ToolResultContent) {
        let Some(call) = self.asked.next() else { return };
        self.results.push(UserContent::tool_result(call.id.clone(), call.function.name.clone(), vec![content]));
        self.calls.push(AssistantContent::ToolCall(call));
    }
}

/// Everything that looks at the call (the repeated one, the read, the failed action) sees what the tool gets.
fn repaired(mut call: ToolCall) -> ToolCall {
    if let Value::Object(args) = crate::modules::tools::registry().coerced_args(call.function.name.as_str(), &call.function.arguments_value()) {
        call.function.arguments = args;
    }
    call
}

fn call_key(call: &ToolCall) -> String {
    format!("{}\u{0}{}", call.function.name, call.function.arguments_value())
}

/// Neighbouring reads form one batch; anything else is alone, so an action never overtakes the read it
/// depends on. A repeated call starts a new batch: it answers with the result of the first one.
fn batches(calls: &[ToolCall]) -> Vec<&[ToolCall]> {
    let is_read = |call: &ToolCall| super::read_calls::runs_beside_others(call.function.name.as_str(), &call.function.arguments_value());
    let mut batches = Vec::new();
    let mut start = 0;
    for end in 1..=calls.len() {
        let joins = calls.get(end).is_some_and(|next| {
            is_read(next) && is_read(&calls[end - 1]) && !calls[start..end].iter().any(|call| call_key(call) == call_key(next))
        });
        if !joins {
            batches.push(&calls[start..end]);
            start = end;
        }
    }
    batches
}

/// Resposta que não passa pelo registro: chamada repetida, catálogo de tools ou recusa.
fn answer_without_running(call: &ToolCall, offered: &[String], state: &mut TurnState<'_>) -> Option<Result<Value, String>> {
    let name = call.function.name.as_str();
    if let Some(previous) = state.succeeded.get(&call_key(call)) {
        return Some(Ok(serde_json::json!({ "success": true, "alreadyDone": true, "previous": previous })));
    }
    // Só roda o que este turno ofereceu: o registro tem tools que um subagente (ou um turno
    // sem tools) nunca recebeu, e o nome vem do modelo.
    if !was_offered(offered, name) {
        return Some(Err("this tool is not available in this turn; nothing was run".to_string()));
    }
    // Leaving the list does not stop a tool that is called through the catalog.
    if failure_tracker::failure_tracker().is_blocked(name) {
        return Some(Err("this tool failed three times in a row and is off for a few minutes; nothing was run".to_string()));
    }
    // Carregar tools é estado DESTE turno, não efeito no mundo: responde aqui, sem o registro.
    if name == CATALOG_TOOL {
        return Some(Ok(state.catalog.handle(&call.function.arguments_value())));
    }
    // Argumentos que não são JSON válido (resposta cortada pelo teto de tokens, por exemplo)
    // chegam aqui só como o PREFIXO que deu para ler: rodar a tool com isso executaria uma
    // ação pela metade. O modelo recebe o erro e pode refazer a chamada.
    let cut_off = call.function.invalid_arguments.is_some();
    cut_off.then(|| Err("tool arguments were not valid JSON (the call was cut off); nothing was run".to_string()))
}

type Finished = (Result<Ran, Stopped>, u64);

async fn execute(call: &ToolCall, answer: Option<Result<Value, String>>, abort: &TurnAbortSignal, limit: Duration) -> Finished {
    let started = std::time::Instant::now();
    let ran = match answer {
        Some(outcome) => Ok(Ran { outcome, contexts: vec![] }),
        None if abort.is_aborted() => Err(Stopped { still_running: false }),
        None => plugin_tools::execute(call.function.name.as_str(), call.function.arguments_value(), abort, limit).await,
    };
    (ran, started.elapsed().as_millis() as u64)
}

async fn run_batch(
    batch: &[ToolCall],
    offered: &[String],
    state: &mut TurnState<'_>,
    abort: &TurnAbortSignal,
    observer: &dyn TurnObserver,
    limit: Duration,
    step: &mut ToolStep,
) -> Result<(), TurnError> {
    let mut running = Vec::new();
    for call in batch {
        observer.emit(TurnEvent::ToolCallStarted { name: call.function.name.to_string() });
        running.push(execute(call, answer_without_running(call, offered, state), abort, limit));
    }
    // Same task, not `tokio::spawn`: a tool that calls the model must still count as part of this turn.
    let mut finished = futures::stream::iter(running).buffered(MAX_PARALLEL_READS);
    let mut stopped = abort.is_aborted();
    for call in batch {
        let Some((ran, duration_ms)) = finished.next().await else { break };
        stopped |= ran.is_err();
        settle(call, ran, duration_ms, state, observer, step);
    }
    if stopped {
        observer.emit(TurnEvent::ThinkingStop);
        return Err(TurnError::Aborted);
    }
    Ok(())
}

/// Reports one call to the screen and to the model.
fn settle(call: &ToolCall, ran: Result<Ran, Stopped>, duration_ms: u64, state: &mut TurnState<'_>, observer: &dyn TurnObserver, step: &mut ToolStep) {
    let name = call.function.name.to_string();
    let action = call.function.arguments.get("action").and_then(Value::as_str).map(str::to_owned);
    let Ran { outcome, contexts } = match ran {
        Ok(ran) => ran,
        Err(stopped) => {
            observer.emit(TurnEvent::ToolCallFinished { name, action, ok: false, result: stopped.report(), duration_ms });
            return;
        }
    };
    step.contexts.extend(contexts);
    let ok = crate::modules::tools::outcome::succeeded(&outcome);
    step.acted |= name != CATALOG_TOOL && (ok || matches!(&outcome, Err(error) if error.starts_with(TIMED_OUT)));
    record_outcome(&name, ok, &outcome, call_key(call), state.succeeded);
    let missed = !ok && !crate::modules::tools::outcome::is_refusal(&outcome);
    let note = missed.then(|| state.catalog.reveal(&name)).flatten();
    let (content, result) = match outcome {
        Ok(value) => (ToolResultContent::json(with_note(value.clone(), note.as_deref())), value),
        Err(err) => (ToolResultContent::text(format!("Tool execution failed: {err}{}", note.map(|note| format!("\n{note}")).unwrap_or_default())), serde_json::json!({ "success": false, "error": err })),
    };
    observer.emit(TurnEvent::ToolCallFinished { name: name.clone(), action, ok, result, duration_ms });
    step.answer(content);
    step.executed.push(name);
}

fn with_note(mut answer: Value, note: Option<&str>) -> Value {
    if let (Some(fields), Some(note)) = (answer.as_object_mut(), note) {
        fields.insert("howToCall".into(), note.into());
    }
    answer
}

fn was_offered(offered: &[String], name: &str) -> bool {
    let normalize = crate::modules::tools::ToolRegistry::normalize_name;
    let wanted = normalize(name);
    offered.iter().any(|candidate| normalize(candidate) == wanted)
}

/// O usuário parou o turno durante a chamada. `still_running`: ela não foi interrompida, e dizer
/// "cancelado" seria mentira.
pub(super) struct Stopped {
    pub(super) still_running: bool,
}

impl Stopped {
    fn report(&self) -> Value {
        if self.still_running {
            serde_json::json!({ "success": false, "stillRunning": true })
        } else {
            serde_json::json!({ "success": false, "error": "cancelled" })
        }
    }
}

/// Executa a tool numa task própria e espera por ela, pelo abort e pelo teto.
///
/// O que o abort/teto cancelam é a ESPERA, e só uma chamada de efeito nulo é de fato interrompida
/// (`JoinHandle::abort`: ler/consultar é seguro de largar no meio). "Destrutiva" aqui é a tool
/// marcada `destructive` OU a chamada que o broker pergunta ao usuário (`is_llm_gated_call`:
/// `memory_console clear_episodic`, `habits clear`, `export_data`, `desktop launch`... — risco que
/// depende da AÇÃO, não do nome). Essa — já aprovada, ou ainda esperando a aprovação — roda até o fim na task solta: largá-la no
/// meio de um `delete`/`launch` deixaria o efeito pela metade, e o turno só deixa de esperar o
/// resultado (que o modelo não vai mais ler). Custo aceito: uma aprovação concedida DEPOIS do abort
/// ainda executa a ação que o próprio usuário aprovou.
pub(super) async fn execute_observing_abort(name: &str, args: Value, abort: &TurnAbortSignal, limit: Duration) -> Result<Result<Value, String>, Stopped> {
    let registry = crate::modules::tools::registry();
    let destructive = registry.must_finish_once_started(name, &args);
    let owned_name = name.to_string();
    let mut task = tauri::async_runtime::spawn(llm_gate::carry_turn_context(async move { registry.execute_as(crate::modules::tools::ToolOrigin::Llm, &owned_name, args).await }));
    let mut abort = abort.clone();
    let outcome = tokio::select! {
        joined = &mut task => return Ok(joined.unwrap_or_else(|e| Err(format!("tool task failed: {e}")))),
        _ = abort.wait_aborted() => Err(Stopped { still_running: destructive }),
        _ = tokio::time::sleep(limit) => Ok(Err(format!("{TIMED_OUT} {name} did not finish within {}s", limit.as_secs()))),
    };
    if !destructive {
        task.abort();
    }
    outcome
}

/// Port de `recordOutcome` (`tool-call-tracker.ts`) — toda falha aqui conta como "strike" (sem
/// `errorCode` estruturado para separar soft failure, ver o cabeçalho de `failure_tracker.rs`),
/// menos a recusa (do usuário no diálogo de aprovação ou de um plugin): a tool nem rodou, não está quebrada. A
/// dica de `record_failure` só é logada, nunca reinjetada por chamada individual — só o bloco
/// agregado (`self_healing_context`) entra no prompt.
fn record_outcome(name: &str, ok: bool, outcome: &Result<Value, String>, call_key: String, succeeded: &mut HashMap<String, Value>) {
    // A bad catalog call is a slip of the model: blocking the catalog would take every tool behind it away.
    let tracker = failure_tracker::failure_tracker();
    if crate::modules::tools::outcome::is_refusal(outcome) || name == CATALOG_TOOL || tracker.is_blocked(name) {
        return;
    }
    if ok {
        tracker.record_success(name);
        if let Ok(value) = outcome {
            succeeded.entry(call_key).or_insert_with(|| value.clone());
        }
    } else if let Some(hint) = tracker.record_failure(name) {
        log::warn!("{hint}");
    }
}

#[cfg(test)]
#[path = "tool_step_tests.rs"]
mod tests;
