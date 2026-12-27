//! Os hooks de um plugin de verdade (processos) mudando um turno do laço real.

use super::*;
use crate::modules::agent_plugins::testing_tests::with_hooks;

const CONTINUE: &str = r#"{"decision":"continue","reason":"falta testar"}"#;

async fn chat(model: FakeModel, tools: Vec<ToolDefinition>) -> (Result<TurnResult, TurnError>, CollectingObserver) {
    let (_handle, signal) = TurnAbortHandle::new();
    let observer = CollectingObserver::new();
    let turn = run_turn(model.model(), "system".into(), vec![], "olá", tools, 8, None, None, None, signal, &observer);
    (plugin_stop::allow(turn).await, observer)
}

fn counting(name: &str) -> (ToolDefinition, Arc<AtomicUsize>) {
    let runs = Arc::new(AtomicUsize::new(0));
    register_test_tool(name, Arc::new(CountingTool(Arc::clone(&runs))));
    (ToolDefinition::new(ToolName::new(name).unwrap(), "", json!({ "type": "object" })), runs)
}

#[tokio::test]
async fn a_plugin_refusal_keeps_the_tool_from_running_and_tells_the_model_why() {
    let (tool, runs) = counting("plugin_denied_test_turn");
    let model = FakeModel::new(vec![call("a", "plugin_denied_test_turn"), vec![FakeChunk::Text("Não posso.")]]);
    let hooks = [("PreToolUse", r#"{"decision":"deny","reason":"proibido hoje"}"#), ("PostToolUse", r#"{"additional_context":"nunca"}"#)];
    let (result, _) = with_hooks(&hooks, chat(model.clone(), vec![tool])).await;

    assert_eq!(result.unwrap().text, "Não posso.");
    assert_eq!(runs.load(Ordering::SeqCst), 0);
    let second = model.requests.lock().unwrap()[1].clone();
    assert!(second.contains("Demo: proibido hoje"), "{second}");
    assert!(!second.contains("nunca"), "PostToolUse não vale para uma chamada que não rodou");
}

#[tokio::test]
async fn context_after_a_tool_reaches_the_model_before_it_answers() {
    let (tool, runs) = counting("plugin_context_test_turn");
    let model = FakeModel::new(vec![call("a", "plugin_context_test_turn"), vec![FakeChunk::Text("Feito.")]]);
    let (result, _) = with_hooks(&[("PostToolUse", r#"{"additional_context":"confira o log"}"#)], chat(model.clone(), vec![tool])).await;

    assert_eq!((result.unwrap().text.as_str(), runs.load(Ordering::SeqCst)), ("Feito.", 1));
    assert!(model.requests.lock().unwrap()[1].contains("Demo: confira o log"));
}

/// Um plugin que pede para continuar sempre não prende o turno, e tudo o que foi dito fica no texto final.
#[tokio::test]
async fn stop_continues_the_same_turn_up_to_the_cap() {
    let model = FakeModel::new(["um", "dois", "três", "quatro", "cinco"].map(|text| vec![FakeChunk::Text(text)]).to_vec());
    let (result, observer) = with_hooks(&[("Stop", CONTINUE)], chat(model.clone(), vec![])).await;

    assert_eq!(result.unwrap().text, "um\n\ndois\n\ntrês\n\nquatro");
    assert_eq!(model.call_count(), 4);
    assert!(model.requests.lock().unwrap()[1].contains("Demo: falta testar"));
    let spoken: String = observer.events().into_iter().filter_map(|event| if let TurnEvent::TextChunk(text) = event { Some(text) } else { None }).collect();
    assert_eq!(spoken, "um\n\ndois\n\ntrês\n\nquatro", "o que sai na voz é o que fica no histórico");
}

/// A resposta já entregue sobrevive ao que der errado depois, e o turno não recomeça em outro provedor.
#[tokio::test]
async fn a_failed_continuation_keeps_the_answer_already_given() {
    let provider_down = FakeModel::new(vec![vec![FakeChunk::Text("pronto")]]).failing_stream_at(1);
    let silent = FakeModel::new(vec![vec![FakeChunk::Text("pronto")], vec![]]);
    for model in [provider_down, silent] {
        let (result, _) = with_hooks(&[("Stop", CONTINUE)], chat(model.clone(), vec![])).await;
        assert_eq!(result.unwrap().text, "pronto");
        assert_eq!(model.call_count(), 2);
    }
}

struct StopAt(&'static str, TurnAbortHandle);

impl TurnObserver for StopAt {
    fn emit(&self, event: TurnEvent) {
        if matches!(event, TurnEvent::TextChunk(text) if text.contains(self.0)) {
            self.1.abort();
        }
    }
}

/// Parar durante a continuação: o que o usuário já tinha recebido continua sendo a resposta do turno.
#[tokio::test]
async fn stopping_the_continuation_keeps_the_answer_already_given() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text("pronto")], vec![FakeChunk::Text("e mais"), FakeChunk::Text(" isto")]]);
    let (handle, signal) = TurnAbortHandle::new();
    let observer = StopAt("mais", handle);
    let turn = run_turn(model.model(), "system".into(), vec![], "olá", vec![], 8, None, None, None, signal, &observer);
    let result = with_hooks(&[("Stop", CONTINUE)], plugin_stop::allow(turn)).await;
    assert_eq!((result.unwrap().text.as_str(), model.call_count()), ("pronto", 2));
}

/// Subagentes e tarefas de fundo rodam o mesmo laço: `Stop` é só da conversa.
#[tokio::test]
async fn stop_does_not_reach_a_turn_outside_the_chat() {
    let model = FakeModel::new(vec![vec![FakeChunk::Text("só isto")]]);
    let result = with_hooks(&[("Stop", CONTINUE)], run_with_tools(model.clone(), vec![], 4)).await;
    assert_eq!((result.unwrap().text.as_str(), model.call_count()), ("só isto", 1));
}

#[tokio::test]
async fn prompt_context_ends_up_in_the_turn_prompt() {
    let (store, _dir) = store();
    let prompt = crate::modules::agent_plugins::with_contexts(vec!["Demo: fale em rimas".into()], async { finish_system_prompt("base".into(), "", None, "olá", &store) }).await;
    assert!(prompt.contains("Demo: fale em rimas"));
}
