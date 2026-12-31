//! What every chat request starts with (her personality and the tools; the list `first_move` chooses from),
//! read by the local model before anyone speaks.
//!
//! llama.cpp resumes a hybrid model such as qwen3.5 only from the points it saved near the end of an
//! earlier request, and a turn ends in what was just said: every turn read those 8 thousand tokens again.
//! A request that ends where the shared part ends leaves a point right there. Any other model finds its
//! cache filled for the first message. It yields to a chat turn like any background work, and starts again.

use std::hash::{DefaultHasher, Hash, Hasher};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use futures::StreamExt;
use rig_core::completion::{CompletionRequest, Message};

use super::{build_ollama_additional_params, build_ollama_model, chat_tool_definitions, first_move, interjection, llm_gate, persona, provider_error_text, tool_catalog, ConfigStore, TurnLlmConfig};

/// As long as Ollama keeps the model after the last request (`OLLAMA_KEEP_ALIVE`): the points go with it.
const KEPT_FOR: Duration = Duration::from_secs(30 * 60);

static LAST: Mutex<Option<(u64, Instant)>> = Mutex::new(None);

pub(in crate::modules::brain) async fn run(store: &ConfigStore, config: &TurnLlmConfig) -> Result<(), String> {
    if !first_move::runs_here(&config.base_url) {
        return Ok(());
    }
    let starts = starts(store).await?;
    let mut hasher = DefaultHasher::new();
    format!("{} {} {starts:?}", config.model, config.num_ctx).hash(&mut hasher);
    let what = hasher.finish();
    let last = *LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner());
    if last.is_some_and(|(read, at)| read == what && at.elapsed() < KEPT_FOR) {
        return Ok(());
    }
    for start in starts {
        let request = start.max_tokens(Some(1)).additional_params(Some(build_ollama_additional_params(config)));
        match llm_gate::as_background(|| read(config, request.clone())).await {
            Some(done) => done?,
            // Too slow for this to pay off: trying again at every message would only keep it busy.
            None => log::info!("ollama: este computador demora demais para ler o começo do prompt antes da conversa"),
        }
    }
    *LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some((what, Instant::now()));
    Ok(())
}

async fn read(config: &TurnLlmConfig, request: CompletionRequest) -> Result<(), String> {
    let mut stream = build_ollama_model(config).stream(request).map_err(|error| provider_error_text(&error))?;
    while let Some(item) = stream.next().await {
        item.map_err(|error| provider_error_text(&error))?;
    }
    Ok(())
}

/// Each one as the turn sends it, with nothing said yet: an empty message never leaves, only what comes before it.
async fn starts(store: &ConfigStore) -> Result<Vec<CompletionRequest>, String> {
    let system = persona::system_prompt::build_split_system_prompt(store, "")?.system;
    let tools = chat_tool_definitions(store);
    // In a conversation she also has the tools that need someone there.
    let active = interjection::listening(Default::default(), async { tool_catalog::LazyCatalog::new(tools.clone()).active() }).await;
    let turn = CompletionRequest::from(vec![Message::user("")]).preamble(system).tools(active);
    Ok(vec![turn, CompletionRequest::from(first_move::question(&tools, ""))])
}
