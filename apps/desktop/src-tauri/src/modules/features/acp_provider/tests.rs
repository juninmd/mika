//! O caminho inteiro contra um agente de mentira em Node: processo, sessão, MCP local e laço de turno.

use std::path::PathBuf;

use rig_core::completion::{AssistantContent, CompletionRequest, Message, ToolDefinition};
use rig_core::message::{ToolResultContent, UserContent};
use serde_json::json;

use super::*;
use crate::modules::integrations::settings::Settings;

const FAKE_AGENT: &str = include_str!("fake-agent.cjs");

struct Home(PathBuf);

impl Drop for Home {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// A conexão é uma só por processo e vive no runtime do app: os testes rodam nele, um de cada vez.
fn run(test: impl std::future::Future<Output = ()>) {
    static ONE_AT_A_TIME: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let _turn = ONE_AT_A_TIME.lock().unwrap_or_else(|e| e.into_inner());
    tauri::async_runtime::block_on(test);
}

fn home(scenario: &str) -> (ConfigStore, Home) {
    let dir = std::env::temp_dir().join(format!("mika-acp-provider-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let script = dir.join("fake-agent.cjs");
    std::fs::write(&script, FAKE_AGENT).unwrap();
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    let agent = AcpAgent {
        id: "falso".into(),
        name: "Falso".into(),
        command: "node".into(),
        args: vec![script.to_string_lossy().into_owned(), scenario.into()],
        ..Default::default()
    };
    settings::save(&dir, &store, &Settings { acp_agents: vec![agent], acp_auto_detect_off: true, ..Default::default() }).unwrap();
    store.set("llm.provider", json!("acp")).unwrap();
    store.set("llm.acpAgentId", json!("falso")).unwrap();
    (store, Home(dir))
}

fn mood_tool() -> ToolDefinition {
    let parameters = json!({ "type": "object", "properties": { "person": { "type": "string" } } });
    serde_json::from_value(json!({ "name": "get_mood", "description": "mood", "parameters": parameters })).unwrap()
}

/// O resultado de uma tool como o laço de turno devolve.
fn answered(call: &rig_core::message::ToolCall, text: impl Into<String>) -> UserContent {
    UserContent::tool_result(call.id.clone(), call.function.name.clone(), vec![ToolResultContent::text(text.into())])
}

fn calls_of(choice: &[AssistantContent]) -> Vec<rig_core::message::ToolCall> {
    choice.iter().filter_map(|c| if let AssistantContent::ToolCall(call) = c { Some(call.clone()) } else { None }).collect()
}

fn text_of(choice: &[AssistantContent]) -> String {
    choice.iter().filter_map(|c| if let AssistantContent::Text(t) = c { Some(t.text.as_str()) } else { None }).collect()
}

#[test]
fn the_chosen_model_answers_and_sees_the_system_prompt_and_the_image() {
    run(async {
        let (store, _home) = home("echo");
        let model = AcpProvider.build_model(&store, "vendor/vision", Some(true)).unwrap();
        let message = Message::User { content: vec![UserContent::text("o que é isto?"), UserContent::image_base64("QUJD", Some(rig_core::message::ImageMediaType::PNG), None)] };
        let reply = model.call(CompletionRequest::new(message).preamble("Você é a Mika.")).await.unwrap();
        let seen: serde_json::Value = serde_json::from_str(&text_of(&reply.choice)).unwrap();
        assert_eq!(seen["model"], "vendor/vision");
        assert_eq!(seen["images"], json!(["image/png:QUJD"]));
        let text = seen["text"].as_str().unwrap();
        assert!(text.contains("Você é a Mika.") && text.contains("o que é isto?"), "{text}");
        assert_eq!((reply.usage.input_tokens, reply.usage.output_tokens), (Some(10), Some(5)));
    });
}

/// The tools run in Mika's own loop, so the agent's single prompt has to wait for them and go on.
#[test]
fn a_tool_round_suspends_the_prompt_and_the_results_continue_it() {
    run(async {
        let (store, _home) = home("tools");
        let model = AcpProvider.build_model(&store, "", None).unwrap();
        let ask = |messages: Vec<Message>| CompletionRequest::from(messages).tools(vec![mood_tool()]);

        let first = model.call(ask(vec![Message::user("como estão?")])).await.unwrap();
        let calls = calls_of(&first.choice);
        assert_eq!(calls.len(), 2, "parallel calls arrive in one round");

        let results = calls.iter().map(|call| answered(call, format!("humor de {}", call.function.arguments["person"].as_str().unwrap()))).collect();
        let messages = vec![Message::user("como estão?"), Message::from(first.choice.clone()), Message::User { content: results }];
        let last = model.call(ask(messages)).await.unwrap();
        assert_eq!(text_of(&last.choice), "prompt 1: humor de Ana | humor de Bia");
    });
}

/// The tool-free wrap-up round and a catalog change cannot continue the suspended prompt.
#[test]
fn when_the_offered_tools_change_the_conversation_restarts_with_its_transcript() {
    run(async {
        let (store, _home) = home("tools");
        let model = AcpProvider.build_model(&store, "", None).unwrap();
        let first = model.call(CompletionRequest::new(Message::user("como estão?")).tools(vec![mood_tool()])).await.unwrap();
        let results = calls_of(&first.choice).iter().map(|call| answered(call, "calma")).collect();
        let messages = vec![Message::user("como estão?"), Message::from(first.choice.clone()), Message::User { content: results }];
        let last = model.call(CompletionRequest::from(messages)).await.unwrap();
        let text = text_of(&last.choice);
        assert!(text.starts_with("prompt 2: ") && text.contains("[tool get_mood result] calma"), "{text}");
    });
}

#[test]
fn an_agent_that_refuses_the_model_or_dies_is_an_error_with_the_reason() {
    run(async {
        let (store, _home) = home("echo");
        let unknown = AcpProvider.build_model(&store, "vendor/none", None).unwrap();
        let error = unknown.call(CompletionRequest::new(Message::user("oi"))).await.unwrap_err().to_string();
        assert!(error.contains("vendor/none"), "{error}");

        let (store, _home) = home("dies");
        let model = AcpProvider.build_model(&store, "", None).unwrap();
        let error = model.call(CompletionRequest::new(Message::user("oi"))).await.unwrap_err().to_string();
        assert!(error.contains("sem login"), "{error}");
    });
}

#[test]
fn models_come_from_the_session_with_what_the_agent_announces() {
    run(async {
        let (store, _home) = home("echo");
        let models = AcpProvider.list_models(&store).await.unwrap();
        assert_eq!(models.iter().map(|m| m["id"].as_str().unwrap()).collect::<Vec<_>>(), ["vendor/text", "vendor/vision"]);
        assert_eq!((&models[0]["supportsVision"], &models[0]["supportsTools"]), (&json!(true), &json!(true)));
        assert_eq!(AcpProvider.profile(&store, "vendor/vision").await.unwrap().image_input, Some(true));
        assert!(AcpProvider.profile(&store, "vendor/none").await.is_err());
    });
}

/// The agent reaches the internet on its own, where offline mode cannot follow it.
#[test]
fn offline_mode_and_a_missing_agent_stop_before_any_process_starts() {
    run(async {
        let (store, _home) = home("echo");
        store.set("privacy.offlineMode", json!(true)).unwrap();
        assert!(AcpProvider.build_model(&store, "", None).unwrap_err().contains("offline"));
        store.set("privacy.offlineMode", json!(false)).unwrap();
        store.set("llm.acpAgentId", json!("sumiu")).unwrap();
        assert!(!AcpProvider.is_ready(&store));
        assert!(AcpProvider.build_model(&store, "", None).unwrap_err().contains("sumiu"));
    });
}

/// Sem o registro no boot, o `llm.provider` salvo cairia calado no Ollama.
#[test]
fn once_registered_the_core_resolves_the_provider_and_its_model() {
    register();
    let (store, _home) = home("echo");
    store.set("llm.acpModel", json!("vendor/vision")).unwrap();
    assert_eq!(crate::modules::brain::llm_provider::resolve_provider_id(&store), "acp");
    assert_eq!(crate::modules::brain::llm_provider::resolve_remote_config(&store, "acp").model, "vendor/vision");
}
