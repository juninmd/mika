//! O evento `Stop` dos plugins (`modules::agent_plugins`) dentro do turno do chat: a resposta está pronta
//! e um plugin pode pedir mais trabalho. O que já foi dito vale sempre: um erro na continuação não o apaga
//! nem refaz o turno.
//!
//! Só o chat abre o portão ([`allow`]); subagentes e tarefas de fundo rodam o mesmo laço sem ele.

use std::future::Future;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use super::{TurnAbortSignal, TurnError, TurnResult};
use crate::modules::agent_plugins;

#[derive(Default)]
struct Gate {
    /// Continuations the plugins asked for; a goal (`turn::goal`) has a limit of its own.
    rounds: AtomicUsize,
    said: Mutex<Vec<String>>,
}

tokio::task_local! {
    static GATE: Arc<Gate>;
}

impl Gate {
    fn said(&self) -> Vec<String> {
        self.said.lock().unwrap_or_else(|e| e.into_inner()).clone()
    }

    fn close(&self, result: Result<TurnResult, TurnError>) -> Result<TurnResult, TurnError> {
        let mut said = self.said();
        if said.is_empty() {
            return result;
        }
        let last = match result {
            // Parar também cai aqui: descartar o turno apagaria do histórico uma resposta que o usuário já leu.
            Err(error) => {
                log::warn!("turno: a continuação não terminou ({error}); fica a resposta que já tinha saído");
                TurnResult { text: String::new(), usage: Default::default(), served_by_failover: false, failover_paid: false, outgrew_model: false }
            }
            Ok(turn) => turn,
        };
        said.extend(Some(last.text.clone()).filter(|text| !text.is_empty()));
        Ok(TurnResult { text: said.join("\n\n"), ..last })
    }
}

pub(super) async fn allow(turn: impl Future<Output = Result<TurnResult, TurnError>>) -> Result<TurnResult, TurnError> {
    let gate = Arc::new(Gate::default());
    let result = GATE.scope(Arc::clone(&gate), turn).await;
    gate.close(result)
}

/// Já existe resposta completa neste turno: ele nunca mais recomeça do zero.
pub(super) fn has_answer() -> bool {
    GATE.try_with(|gate| !gate.said().is_empty()).unwrap_or(false)
}

/// `text` já chegou ao usuário e o turno segue: ele entra na resposta final.
pub(super) fn delivered(text: &str) {
    let _ = GATE.try_with(|gate| gate.said.lock().unwrap_or_else(|e| e.into_inner()).push(text.trim().to_string()));
}

/// `Some(aviso)`: os plugins querem que ela continue depois de `text`.
pub(super) async fn continuation(text: &str, abort: &TurnAbortSignal) -> Option<String> {
    let gate = GATE.try_with(Arc::clone).ok()?;
    let rounds = gate.rounds.load(Ordering::SeqCst);
    let mut abort = abort.clone();
    let reasons = tokio::select! {
        reasons = agent_plugins::stop(has_answer()) => reasons,
        _ = abort.wait_aborted() => return None,
    };
    if reasons.is_empty() {
        return None;
    }
    if rounds >= agent_plugins::MAX_CONTINUATIONS {
        log::warn!("turno: um plugin pediu para continuar pela {}ª vez; o limite é {rounds} e o turno termina aqui", rounds + 1);
        return None;
    }
    gate.rounds.fetch_add(1, Ordering::SeqCst);
    delivered(text);
    Some(format!("[INTERNAL SYSTEM NOTICE: this is not from the user] Your answer above was already delivered. Installed plugins ask you to continue before finishing:\n{}\nDo what is missing and answer only with what is new.", reasons.join("\n")))
}
