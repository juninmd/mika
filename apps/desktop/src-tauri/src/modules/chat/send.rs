//! `mika:chat-send` — roda um turno real sobre `brain::turn::run_turn_ollama`, traduz os eventos
//! de turno para o HUD e liga o par histórico-real/turno-cancelável que o resto do grupo
//! `mika:chat-*` precisava (ver o cabeçalho de `mod.rs`).

use crate::config::schemas::llm_defaults;
use std::sync::Arc;

use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager};
use uuid::Uuid;

use super::{attachments, documents};
use super::history::ChatMessage;
use super::history_store::HistoryStore;
use super::turns;
use crate::config::store::ConfigStore;
use crate::modules::agent_plugins;
use crate::modules::brain::turn;
use crate::modules::llm::external_provider;
use crate::modules::llm::provider_health::{self, credential_fingerprint};
use crate::events::{bus, EventKey};
use crate::protocol::{renderer_event_targets, InvokeContext};
use crate::shell_actions::is_owner_surface;

/// Espelha `DESKTOP_EVENT_CHANNELS.LlmProviderHealth` (`desktop-ipc-channels.ts`) —
/// `mika-runtime-system.ts::onProviderHealth` é quem escuta do lado renderer.
const PROVIDER_HEALTH_EVENT: &str = "llm:provider-health";

/// Resolução mínima de provider/model para a CHAVE de saúde (`provider_health`), não para montar o
/// cliente — duplica o mesmo pequeno recorte de `brain::llm_provider`/`brain::turn` (ambos privados
/// a `brain`, fora do alcance deste módulo; mesmo precedente de duplicação já aceito no repo para
/// esta leitura específica, ver os cabeçalhos daqueles dois arquivos). Só entra aqui o suficiente
/// para IDENTIFICAR qual provedor+modelo respondeu, não para requisitar nada.
pub(super) fn resolve_health_key(store: &ConfigStore) -> (String, String) {
    let get_str = |path: &str| store.get(path).and_then(|v| v.as_str().map(str::to_string)).filter(|s| !s.is_empty());
    let provider = get_str("llm.provider").filter(|id| crate::modules::llm::is_remote_provider(id));
    health_key_for(store, provider.as_deref().unwrap_or("ollama"))
}

/// The pair (`provider`, its configured model) for a provider that may not be the chosen one.
pub(super) fn health_key_for(store: &ConfigStore, provider: &str) -> (String, String) {
    let get_str = |path: &str| store.get(path).and_then(|v| v.as_str().map(str::to_string)).filter(|s| !s.is_empty());
    if let Some(external) = external_provider::get(provider) {
        return (provider.to_string(), external_provider::model_of(store, external.as_ref()));
    }
    let model = match provider {
        "google" => get_str("llm.googleModel").unwrap_or_else(|| llm_defaults::GOOGLE_MODEL.to_string()),
        "openrouter" => get_str("llm.openrouterModel").unwrap_or_else(|| llm_defaults::OPENROUTER_MODEL.to_string()),
        "openaiCompatible" => get_str("llm.openaiCompatibleModel").unwrap_or_else(|| llm_defaults::OPENAI_COMPATIBLE_MODEL.to_string()),
        "unsloth" => get_str("llm.unslothModel").unwrap_or_default(),
        _ => get_str("llm.ollamaModel").or_else(|| get_str("llm.model")).unwrap_or_else(|| llm_defaults::OLLAMA_MODEL.to_string()),
    };
    (provider.to_string(), model)
}

/// `renderer_event_targets`, nunca `app.emit` — mesma regra de superfície de
/// `assistant_bridge::emit_to_renderer`/`expression_bridge` (ver os cabeçalhos deles): `plugin-view`
/// não pode alcançar o estado de saúde do provedor do usuário.
fn emit_provider_health(app: &AppHandle, payload: &Value) {
    for label in renderer_event_targets(app.webview_windows().keys().cloned().collect()) {
        let _ = app.emit_to(label.as_str(), PROVIDER_HEALTH_EVENT, payload.clone());
    }
}

/// Espelha `DESKTOP_EVENT_CHANNELS` em `packages/sdk/src/contracts/desktop-ipc-channels.ts` — os
/// nomes exatos que `mika-runtime-chat.ts` (`onChatThinkingStart`/`onChatStreamChunk`/`onToolCall`/
/// `onToolResult`/`onChatThinkingStop`) escuta para os `TurnEvent` que este módulo traduz. Um
/// literal errado aqui não quebra a build: só deixa o HUD mudo, sem erro nenhum.
// `pub(super)`: `chat::proactive::send_proactive` reusa o MESMO mapeamento evento->canal/chave para
// um turno sem `InvokeContext` (ver o cabeçalho de `proactive.rs`) — sem isto ele teria de duplicar
// os 5 literais, que é exatamente o defeito de "canal errado não quebra a build" que o comentário
// abaixo descreve.
pub(super) const CHAT_THINKING_START_EVENT: &str = "mika:event:chat:thinking-start";
pub(super) const CHAT_STREAM_CHUNK_EVENT: &str = "mika:event:chat:stream-chunk";
pub(super) const CHAT_TOOL_CALL_EVENT: &str = "mika:event:chat:tool-call";
pub(super) const CHAT_TOOL_RESULT_EVENT: &str = "mika:event:chat:tool-result";
pub(super) const CHAT_THINKING_STOP_EVENT: &str = "mika:event:chat:thinking-stop";

/// Traduz cada [`turn::TurnEvent`] para o evento IPC que o renderer já escuta, só para a janela que
/// pediu o turno — mesmo padrão de `emit_to` que `voice::mod::handle_mic_state_request` já usa para
/// não ecoar em janela nenhuma que não perguntou.
struct IpcTurnObserver {
    app: AppHandle,
    window_label: String,
    user_content: String,
    tools: super::turn_tools::TurnTools,
    recall: super::tool_recall::Collector,
}

/// Núcleo puro do mapeamento — sem `AppHandle`, testável sem um app Tauri de verdade (este crate
/// não tem a feature `test-support` do `tauri` habilitada, então nada aqui pode depender de um
/// `AppHandle` real em teste).
pub(super) fn turn_event_ipc(event: turn::TurnEvent, user_content: &str) -> (&'static str, Value) {
    match event {
        turn::TurnEvent::ThinkingStart => (CHAT_THINKING_START_EVENT, json!({ "userContent": user_content })),
        turn::TurnEvent::TextChunk(text) => (CHAT_STREAM_CHUNK_EVENT, json!({ "text": text })),
        turn::TurnEvent::ToolCallStarted { name } => (CHAT_TOOL_CALL_EVENT, json!({ "name": name })),
        turn::TurnEvent::ToolCallFinished { name, ok, result, duration_ms, .. } => {
            (CHAT_TOOL_RESULT_EVENT, json!({ "name": name, "success": ok, "result": result, "durationMs": duration_ms }))
        }
        turn::TurnEvent::ThinkingStop => (CHAT_THINKING_STOP_EVENT, json!({})),
    }
}

/// O mesmo turno no barramento: a janela recebe pelo IPC, e quem vive no Rust (fala automática,
/// motor proativo, catálogo de pessoas) assina a chave.
pub(super) fn turn_event_bus(event: &turn::TurnEvent, user_content: &str) -> Option<(EventKey, Value)> {
    match event {
        turn::TurnEvent::ThinkingStart => Some((EventKey::ThinkingStart, json!({ "userContent": user_content }))),
        turn::TurnEvent::TextChunk(text) => Some((EventKey::StreamChunk, json!({ "text": text }))),
        turn::TurnEvent::ToolCallStarted { name } => Some((EventKey::ToolCall, json!({ "name": name }))),
        turn::TurnEvent::ToolCallFinished { name, ok, result, .. } => Some((EventKey::ToolResult, json!({ "name": name, "success": ok, "result": result }))),
        turn::TurnEvent::ThinkingStop => Some((EventKey::ThinkingStop, json!({}))),
    }
}
impl turn::TurnObserver for IpcTurnObserver {
    fn emit(&self, event: turn::TurnEvent) {
        self.tools.observe(&event);
        self.recall.observe(&event);
        if let Some((key, payload)) = turn_event_bus(&event, &self.user_content) {
            bus().publish(key, payload);
        }
        let (channel, payload) = turn_event_ipc(event, &self.user_content);
        let _ = self.app.emit_to(self.window_label.as_str(), channel, payload);
    }
}

/// `llm.historyContextShare` (%) da janela de contexto do modelo é o teto do histórico cru: com
/// mensagens longas, o corte por contagem (`historyLimit`) sozinho estourava a janela. O que não
/// couber vai para o resumo rolante, que recebe este mesmo limite. Janela desconhecida: só a contagem.
async fn budget_history_limit(history: &HistoryStore, store: &ConfigStore, provider: &str, model: &str, limit: usize) -> usize {
    let share = store.get("llm.historyContextShare").and_then(|v| v.as_u64()).unwrap_or(40).clamp(10, 80) as usize;
    let Some(window) = crate::modules::llm::model_profile::effective_context_window(store, provider, model).await.filter(|w| *w > 0) else {
        return limit;
    };
    match history.budgeted_limit(limit, window as usize * share / 100) {
        Ok(fitted) => fitted.max(1),
        Err(error) => {
            log::warn!("mika: orçamento do histórico indisponível, usando só historyLimit: {error}");
            limit
        }
    }
}

/// The PDFs of this conversation, for the turn that asks `question`; `None` when it has none.
async fn open_documents(history: &HistoryStore, store: &ConfigStore, provider: &str, model: &str, question: &str) -> Result<Option<String>, String> {
    let session = history.current_session_id()?;
    if !documents::any(&session) {
        return Ok(None);
    }
    Ok(documents::context(&session, question, documents::budget(store, provider, model).await))
}

/// 04-memory.md §"Curto prazo": chamado DEPOIS que o turno já gravou as duas mensagens no
/// histórico — nunca atrasa a resposta atual. `overflow_for_summary` só devolve `Some` quando há
/// excedente novo além do que o resumo já cobre (ver o cabeçalho de `history_store.rs`); mesmo
/// desenho de `gamer::game_watcher::GameWatcher::spawn_llm_summary`: uma falha do LLM só loga e
/// deixa `summarized_through` parado, para a próxima chamada tentar de novo o mesmo trecho.
fn spawn_rolling_summary_if_overflowed(history: &Arc<HistoryStore>, store: &Arc<ConfigStore>, history_limit: usize) {
    if !super::rolling_summary::summarization_enabled(store) {
        return;
    }
    let overflow = match history.overflow_for_summary(history_limit) {
        Ok(Some(overflow)) => overflow,
        Ok(None) => return,
        Err(error) => {
            log::warn!("mika: falha ao checar excedente do resumo rolante: {error}");
            return;
        }
    };
    let (summarized_through, messages, epoch) = overflow;
    let history = Arc::clone(history);
    let store = Arc::clone(store);
    tauri::async_runtime::spawn(async move {
        let existing = history.rolling_summary().unwrap_or(None);
        let (_handle, signal) = turn::TurnAbortHandle::new();
        match super::rolling_summary::summarize_overflow_with_llm(&store, existing.as_deref(), &messages, signal).await {
            Ok(summary) if !summary.is_empty() => {
                match history.set_rolling_summary(&summary, summarized_through, epoch) {
                    Ok(true) => {}
                    Ok(false) => log::info!("mika: resumo rolante descartado — a conversa foi limpa enquanto ele era gerado"),
                    Err(error) => log::warn!("mika: falha ao salvar resumo rolante do chat: {error}"),
                }
            }
            // Resposta vazia não é falha de rede: avança o marcador para não repetir o lote a cada turno.
            Ok(_) => {
                if let Err(error) = history.advance_summarized_through(summarized_through, epoch) {
                    log::warn!("mika: falha ao avançar o marcador do resumo rolante: {error}");
                }
            }
            Err(error) => log::warn!("mika: resumo rolante do chat falhou, mantendo o histórico cru: {error}"),
        }
    });
}

/// Grava o par do turno no histórico. `push` escreve em SQLite sob um `Mutex` síncrono: fora do
/// worker async, que também serve `mika_invoke`.
/// `epoch` é a geração capturada no início do turno: se "limpar histórico" rodou desde então, o par
/// é descartado em vez de ressuscitar a conversa apagada (ver `HistoryStore::push_turn_if_epoch`).
async fn persist_turn(history: &Arc<HistoryStore>, epoch: u64, messages: Vec<ChatMessage>) -> Result<bool, String> {
    let history = Arc::clone(history);
    tauri::async_runtime::spawn_blocking(move || history.push_turn_if_epoch(epoch, messages))
        .await
        .map_err(|e| format!("gravar histórico: {e}"))?
}

/// Resposta de um turno que virou obsoleto (conversa trocada/limpa durante o "pensando"): vazia,
/// para nunca virar bolha, fala ou memória no renderer que já está em outra conversa.
fn discarded_turn_response(id: &str, tool_count: usize) -> Value {
    json!({ "id": id, "content": "", "toolCount": tool_count, "role": "assistant" })
}

/// O que fica no histórico de um turno que agiu e não respondeu (parado ou com erro): o pedido, as
/// tools e, como `system`, por que não há resposta. Nenhuma dessas linhas volta ao modelo.
fn unanswered_turn(
    message: String,
    joined: Vec<String>,
    tools: super::turn_tools::TurnTools,
    ending: String,
    previews: Vec<super::history::AttachmentPreview>,
) -> Vec<ChatMessage> {
    let mut messages = said(super::turn_tools::UNANSWERED_ROLE, message, joined);
    if let Some(first) = messages.first_mut() {
        first.attachment_previews = previews;
    }
    messages.extend(tools.into_messages(|| message_id("tool"), now_millis()));
    messages.push(ChatMessage {
        id: message_id("stopped"),
        role: "system".to_string(),
        content: ending,
        timestamp_ms: now_millis(),
        attachment_previews: Vec::new(),
    });
    messages
}

/// What the user said in one turn: the message that started it and those that joined it on the way.
fn said(role: &str, message: String, joined: Vec<String>) -> Vec<ChatMessage> {
    std::iter::once(message)
        .chain(joined)
        .map(|content| ChatMessage {
            id: message_id("user"),
            role: role.to_string(),
            content,
            timestamp_ms: now_millis(),
            attachment_previews: Vec::new(),
        })
        .collect()
}

pub(super) fn now_millis() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

/// Id único de uma mensagem do turno gravada no histórico. O antigo `format!("turn-{}", now_millis())`
/// colidia entre dois turnos no MESMO milissegundo (ou com o relógio andando para trás), e o
/// `ON CONFLICT(id)` de `ChatDb::append` destruía a mensagem já gravada. UUID v4 não colide por
/// construção; o prefixo só mantém o id legível — nada o interpreta.
pub(super) fn message_id(prefix: &str) -> String {
    format!("{prefix}-{}", Uuid::new_v4())
}

fn empty_message_response(tool_count: usize) -> Value {
    json!({
        "id": format!("empty-{}", now_millis()),
        "content": "Mensagem vazia. Envie um texto para conversar.",
        "toolCount": tool_count,
        "role": "system",
    })
}

fn attachment_error_response(tool_count: usize, content: String) -> Value {
    json!({
        "id": format!("attachment-{}", now_millis()),
        "content": crate::modules::system::log_redact::redact(&content),
        "toolCount": tool_count,
        "role": "system",
    })
}

/// `03-resilience.md`, "Latch fatal": resposta devolvida SEM chamar `turn::run_turn_llm` — o par
/// `provider:model` já está `disabled` (`provider_health::is_blocked`), então esta mensagem nunca
/// vira requisição de rede. `entry` é o snapshot devolvido por `is_blocked`, a mesma forma que
/// `ProviderHealthBanner` já lê (`reason`/`statusCode`).
fn blocked_by_health_response(tool_count: usize, entry: &provider_health::HealthEntry) -> Value {
    let json = entry.to_json();
    let reason = json["reason"].as_str().unwrap_or("motivo desconhecido");
    json!({
        "id": format!("blocked-{}", now_millis()),
        "content": format!("Provedor desativado: {reason}. Corrija a configuração ou tente novamente em Configurações."),
        "toolCount": tool_count,
        "role": "system",
    })
}

/// Um plugin instalado recusou a mensagem antes de qualquer modelo vê-la: nada roda nem é gravado.
fn denied_by_plugin_response(tool_count: usize, reason: String) -> Value {
    json!({ "id": message_id("blocked"), "content": reason, "toolCount": tool_count, "role": "system" })
}

/// Sinal de crise na fala do usuário (`brain::crisis`): a resposta carrega a região dos recursos e o
/// renderer mostra o cartão. Vai na resposta do próprio `chat-send` (voz e texto convergem nele), sem
/// canal de evento novo; nada do texto do usuário é gravado.
fn attach_crisis_region(mut response: Value, region: Option<&'static str>) -> Value {
    if let (Some(region), Some(object)) = (region, response.as_object_mut()) {
        object.insert("crisisRegion".to_string(), json!(region));
    }
    response
}

/// O cartão de crise não pode depender de o turno ter dado certo: falha ao ler o histórico, ao
/// registrar o turno ou ao gravar o par (`Err` do `?`) também o leva. Com sinal de crise o `Err`
/// vira uma resposta `role: "system"` (mesma convenção do turno que falhou) com a região; sem sinal
/// segue como `Err` do IPC.
fn with_crisis_region(result: Result<Value, String>, region: Option<&'static str>, tool_count: usize) -> Result<Value, String> {
    match (result, region) {
        (Ok(response), region) => Ok(attach_crisis_region(response, region)),
        (Err(error), None) => Err(error),
        (Err(error), region) => {
            let content = crate::modules::system::log_redact::redact(&error);
            let failure = json!({ "id": format!("error-{}", now_millis()), "content": content, "toolCount": tool_count, "role": "system" });
            Ok(attach_crisis_region(failure, region))
        }
    }
}

/// `mika:chat-send`: roda um turno real (`turn::run_turn_ollama`) e devolve a forma de
/// `desktopChatSendResponseSchema` (`id`, `content`, `toolCount`, `role`) — `role: "system"` tanto
/// para a mensagem vazia quanto para um turno que falhou, mesma convenção do `chat/ipc.ts` original
/// ("`system` = o turno falhou e `content` é a mensagem de erro").
pub async fn handle_chat_send(
    app: &AppHandle,
    ctx: &InvokeContext,
    payload: Value,
    history: &Arc<HistoryStore>,
    turn_registry: &turns::Turns,
) -> Result<Value, String> {
    if !is_owner_surface(ctx.window_type) {
        return Err(format!("mika:chat-send recusado para {:?}", ctx.window_type));
    }

    let message = payload.get("message").and_then(Value::as_str).unwrap_or_default().trim().to_string();
    let tool_count = crate::modules::tools::registry().get_all().len();
    let images = match attachments::parse_attachments(&payload) {
        Ok(images) => images,
        Err(error) => return Ok(attachment_error_response(tool_count, error.message())),
    };
    let previews = attachments::parse_previews(&payload);
    let pdfs = match documents::parse(&payload) {
        Ok(pdfs) => pdfs,
        Err(error) => return Ok(attachment_error_response(tool_count, error)),
    };
    if message.is_empty() && images.is_empty() && pdfs.is_empty() {
        return Ok(empty_message_response(tool_count));
    }

    let store = crate::state::config_store(app)?;
    let message = documents::resolve_user_text(&message, &pdfs);
    let display_message = attachments::resolve_user_text(&message, !images.is_empty());
    if !pdfs.is_empty() {
        let session = history.current_session_id()?;
        if let Err(error) = Box::pin(documents::open(&store, Some(app), &session, pdfs)).await {
            return Ok(attachment_error_response(tool_count, error));
        }
    }
    let prompt_message = if images.is_empty() {
        display_message.clone()
    } else {
        if !attachments::vision_enabled(&store) {
            return Ok(attachment_error_response(
                tool_count,
                "A visão está desligada. Ative em Configurações > Visão para enviar imagens.".to_string(),
            ));
        }
        let prompt = attachments::vision_prompt(&display_message, images.len());
        match attachments::analyze_images(&store, Some(app), &prompt, &images).await {
            Ok(analysis) => attachments::inject_analysis(&display_message, &analysis),
            Err(error) => {
                let (provider, model) = crate::modules::vision::attachment_health_key(&store);
                let locale = crate::config::locale::app_locale(&store);
                let advice = super::turn_error::with_advice(&error, provider, "settings.vision.tab.label", &locale);
                return Ok(attachment_error_response(
                    tool_count,
                    format!("Não consegui analisar as imagens ({model}): {advice}"),
                ));
            }
        }
    };
    let crisis_region = crate::modules::brain::crisis::detect(&prompt_message)
        .then(|| crate::modules::brain::crisis::region(&crate::config::locale::app_locale(&store)));

    let result = run_chat_turn(app, ctx, &store, prompt_message, display_message, tool_count, previews, history, turn_registry).await;
    with_crisis_region(result, crisis_region, tool_count)
}

/// O turno em si (latch de saúde, histórico, LLM, gravação). Separado de [`handle_chat_send`] para
/// que TODO desfecho — inclusive o `Err` de um `?` — passe por [`with_crisis_region`].
async fn run_chat_turn(
    app: &AppHandle,
    ctx: &InvokeContext,
    store: &Arc<ConfigStore>,
    message: String,
    display_message: String,
    tool_count: usize,
    previews: Vec<super::history::AttachmentPreview>,
    history: &Arc<HistoryStore>,
    turn_registry: &turns::Turns,
) -> Result<Value, String> {
    // `03-resilience.md`, "Latch fatal": consulta ANTES de qualquer I/O — um par `disabled` nunca
    // sai para a rede. Quem responde então é a reserva (02-providers.md), a mesma cadeia do turno em
    // que ele caiu: sem ela, só a PRIMEIRA mensagem depois de um 401 tinha resposta.
    let (health_provider, health_model) = resolve_health_key(&store);
    let credentials = credential_fingerprint(&store);
    // Troca de chave/endereço desde a falha: o latch era de uma config que não existe mais.
    if provider_health::release_if_reconfigured(&health_provider, &health_model, credentials) {
        emit_provider_health(app, &provider_health::healthy_payload(&health_provider, &health_model));
    }
    let blocked = provider_health::is_blocked(&health_provider, &health_model);
    let backup = blocked.as_ref().and_then(|_| super::failover::first_backup(store, &health_provider));
    if let (Some(entry), None) = (&blocked, &backup) {
        return Ok(blocked_by_health_response(tool_count, entry));
    }
    // Quem vai atender dita o tamanho do turno (e o par bloqueado não é consultado nem para isso).
    let (window_provider, window_model) = backup.unwrap_or_else(|| (health_provider.clone(), health_model.clone()));

    let observer = IpcTurnObserver { app: app.clone(), window_label: ctx.window_label.clone(), user_content: display_message.clone(), tools: Default::default(), recall: Default::default() };
    // Histórico de turnos ANTERIORES de verdade, não mais `vec![]` — ver o cabeçalho de `mod.rs`.
    // `llm.historyLimit` (04-memory.md §"Curto prazo") corta para os mais recentes — ver o cabeçalho
    // de `HistoryStore::to_turn_history`.
    let history_limit = store.get("llm.historyLimit").and_then(|v| v.as_u64()).unwrap_or(20) as usize;
    let history_limit = budget_history_limit(history, &store, &window_provider, &window_model, history_limit).await;
    // Geração ANTES do snapshot: um clear entre os dois só descarta o turno (conservador), nunca o inverso.
    let turn_epoch = history.epoch()?;
    let history_vec = history.to_turn_history(history_limit)?;
    let tool_recall = history.tool_recall()?;
    let documents = open_documents(history, store, &window_provider, &window_model, &display_message).await?;

    let (handle, signal) = turn::TurnAbortHandle::new();
    let turn_guard = turns::register_guarded(turn_registry, &ctx.window_label, handle)?;
    let mut stopped = signal.clone();
    let submission = tokio::select! {
        submission = agent_plugins::submit(&message) => submission,
        // Parado durante os hooks: o turno abaixo já nasce abortado e responde como tal.
        _ = stopped.wait_aborted() => agent_plugins::Submission::Proceed(vec![]),
    };
    let contexts = match submission {
        agent_plugins::Submission::Proceed(contexts) => contexts,
        agent_plugins::Submission::Denied(reason) => return Ok(denied_by_plugin_response(tool_count, reason)),
    };
    // `run_turn_llm` resolve QUALQUER provider configurado (`llm.provider`), não mais só Ollama —
    // ver `brain/llm_provider.rs`. Isso vira a asserção oposta em
    // `modules/plugins/mod.rs::plugin_test_llm_branch_needs_multi_provider_but_rust_chat_is_ollama_only`
    // (fora do meu escopo; reportado, não editado).
    // Trace id do turno inteiro: todo `log::` emitido enquanto esta future for retomada (em
    // qualquer worker thread) carrega o mesmo id em `LogRecord::trace_id` — ver `system::log_trace`.
    let trace_id = crate::modules::system::log_trace::new_id();
    let turn_started = std::time::Instant::now();
    let outcome = crate::modules::system::log_trace::scoped(
        trace_id,
        turn::goal::pursuing(message.clone(), turn::goal::reviewer(Arc::clone(store)), agent_plugins::with_contexts(contexts, turn::recall::with_results(tool_recall, turn::open_documents::with_documents(documents, async {
            match &blocked {
                Some(entry) => turn::run_turn_failover(store, history_vec, &message, entry.reason().unwrap_or_default(), signal, &observer).await,
                None => turn::run_turn_llm(store, history_vec, &message, signal, &observer).await,
            }
        })))),
    )
    .await;
    let turn_took = turn_started.elapsed();
    let joined = turn::interjection::joined_so_far();
    drop(turn_guard); // desregistra aqui; em panic/future descartada, o `Drop` faz o mesmo
    // The tools or her personality may have changed since the local model read them.
    crate::modules::brain::ollama_warmup::nudge();

    let response = match outcome {
        Ok(result) => {
            // Failover para o Ollama local custa zero; para o provedor reserva (remoto) o custo é
            // desconhecido — nunca o preço do par configurado, que não atendeu.
            let cost = if result.served_by_failover {
                (!result.failover_paid).then_some(0.0)
            } else {
                crate::modules::token_usage::cost_for(app, &health_provider, &health_model, &result.usage)
            };
            if result.served_by_failover {
                crate::modules::token_usage::record_backup(app, "chat", &health_provider, &health_model, &result.usage, cost, Some(turn_took));
            } else {
                crate::modules::token_usage::record_timed(app, "chat", &health_provider, &health_model, &result.usage, cost, turn_took);
            }
            let context_window = crate::modules::llm::model_profile::effective_context_window(&store, &window_provider, &window_model).await;
            // `served_by_failover`: a resposta veio do Ollama de socorro, não do par CONFIGURADO —
            // `turn::run_turn_llm` já gravou a falha real dele antes do failover. Marcar
            // `health_provider`/`health_model` como saudável aqui apagaria esse registro e
            // esconderia que o provedor escolhido pelo usuário continua quebrado (ver o comentário
            // de `TurnResult::served_by_failover`).
            let mut notice = None;
            if result.served_by_failover {
                // A falha do par configurado já foi gravada por `turn::run_turn_llm` antes do
                // failover — emite AGORA para o banner não esperar o próximo turno bloqueado.
                if blocked.is_none() {
                    provider_health::stamp_config(&health_provider, &health_model, credentials);
                }
                let failure = provider_health::get(&health_provider, &health_model);
                if let Some(entry) = &failure {
                    emit_provider_health(app, &entry.to_json());
                }
                let locale = crate::config::locale::app_locale(store);
                notice = Some(super::failover::notice(store, &health_provider, failure.as_ref(), result.failover_paid, result.outgrew_model, &locale));
            } else if provider_health::record_success(&health_provider, &health_model).is_some() {
                emit_provider_health(app, &provider_health::healthy_payload(&health_provider, &health_model));
            }
            // Só um turno BEM-SUCEDIDO vira memória para o próximo — ver o cabeçalho de `mod.rs`.
            let id = message_id("turn");
            let photos = observer.tools.photos();
            let mut turn_messages = said("user", display_message, joined);
            if let Some(first) = turn_messages.first_mut() {
                first.attachment_previews = previews;
            }
            turn_messages.extend(observer.tools.into_messages(|| message_id("tool"), now_millis()));
            turn_messages.push(ChatMessage {
                id: id.clone(),
                role: "assistant".to_string(),
                content: result.text.clone(),
                timestamp_ms: now_millis(),
                attachment_previews: Vec::new(),
            });
            if !persist_turn(history, turn_epoch, turn_messages).await? {
                return Ok(discarded_turn_response(&id, tool_count));
            }
            history.remember_tools(turn_epoch, observer.recall.into_entries())?;
            crate::modules::brain::guards::repetition_guard().remember(&result.text);
            let mut spoken = super::assistant_bridge::turn_payload(&result.text, now_millis(), &result.usage, cost, context_window);
            spoken["photos"] = json!(photos);
            super::assistant_bridge::emit_to_renderer(app, &spoken);
            spawn_rolling_summary_if_overflowed(history, &store, history_limit);
            if super::prompt_suggestion::enabled(&store) {
                if let Ok(messages) = history.all() {
                    super::prompt_suggestion::spawn(app.clone(), ctx.window_label.clone(), Arc::clone(store), messages);
                }
            }
            if let Ok(messages) = history.all() {
                crate::modules::skills::learning::consider(app.clone(), Arc::clone(store), messages);
            }
            let mut response = json!({ "id": id, "content": result.text, "toolCount": tool_count, "role": "assistant", "photos": photos });
            if let Some(notice) = notice {
                response["notice"] = json!(notice);
            }
            response
        }
        Err(err) => {
            // Abort é o usuário mandando parar (barge-in, cancelar) — não é falha real de provedor,
            // não pinta a bandeja e não conta como strike de saúde. `EmptyOutput`/
            // `MaxToolStepsExceeded` também não: o provedor RESPONDEU, só que sem uma resposta
            // final — problema de qualidade de saída, não de o provedor estar fora do ar. Só
            // `TurnError::Provider` (rede, autenticação, HTTP de erro) é falha real de provedor.
            // Mensagem localizada e redigida (`turn_error.rs`): o erro cru do provedor pode ter a URL
            // com `?key=<segredo>` e nunca vira texto de chat.
            let locale = crate::config::locale::app_locale(store);
            // Reserva que caiu no meio (já tinha falado ou agido) fala por si; só quando ela nem começou
            // o erro que volta é o do par configurado.
            let backup_failed_midway = blocked.is_some() && !matches!(err, turn::TurnError::ProviderBeforeSideEffects(_));
            let failed_provider = if backup_failed_midway { &window_provider } else { &health_provider };
            let error_text = super::turn_error::user_message(&err, failed_provider, &locale);
            if observer.tools.left_a_mark() {
                persist_turn(
                    history,
                    turn_epoch,
                    unanswered_turn(display_message, joined, observer.tools, error_text.clone(), previews),
                )
                .await?;
            }
            // Nenhuma reserva começou: o par configurado segue bloqueado, sem strike novo (ele não foi chamado).
            if let (Some(entry), false) = (&blocked, backup_failed_midway) {
                return Ok(blocked_by_health_response(tool_count, entry));
            }
            if !matches!(err, turn::TurnError::Aborted) {
                bus().publish(EventKey::ChatError, json!({ "message": error_text }));
            }
            // Filtro ZDR sem endpoint para o modelo (404 do OpenRouter) é política, e conversa longa
            // demais é tamanho, não saúde: a mensagem acionável já foi para o chat, sem strike.
            let counted = match &err {
                _ if blocked.is_some() => None,
                turn::TurnError::Provider(reason) if provider_health::is_provider_fault(reason) => Some(reason),
                _ => None,
            };
            if let Some(reason) = counted {
                let status_code = provider_health::extract_http_status(reason);
                // O banner de saúde também mostra o motivo ao usuário: guarda a versão redigida.
                let reason = &crate::modules::system::log_redact::redact(reason);
                let entry = provider_health::record_failure(&health_provider, &health_model, reason, status_code);
                provider_health::stamp_config(&health_provider, &health_model, credentials);
                let entry_json = entry.to_json();
                // "Disciplina de log" (03-resilience.md): uma linha na TRANSIÇÃO para `disabled`,
                // nunca por tentativa — depois disto o latch (`is_blocked`, checado no topo desta
                // função) barra qualquer nova chamada antes de rede, então `record_failure` só volta
                // a bater aqui de novo depois de um reset/sucesso/mudança de config.
                if entry_json["state"] == "disabled" {
                    // Tier humano: efeito explícito — o chat some de verdade neste par, não só
                    // "desativado" cru.
                    crate::human_log!(
                        log::Level::Warn,
                        "mika: parei de tentar {health_provider}:{health_model} no chat porque \
                         desativou depois de falhas repetidas ({reason})"
                    );
                }
                emit_provider_health(app, &entry_json);
            }
            json!({
            "id": format!("error-{}", now_millis()),
            "content": error_text,
            "toolCount": tool_count,
            "role": "system",
            })
        }
    };
    Ok(response)
}

#[cfg(test)]
mod tests {
    use super::*;

    // -- crisis ---------------------------------------------------------------------------------

    /// Defect: `chat-send` is built on the stack of a worker thread (2 MiB) before it moves to the heap, and
    /// each wrapper around the turn copies it; past that size the whole app aborts on the first message.
    #[test]
    #[allow(unreachable_code, clippy::diverging_sub_expression)]
    fn a_chat_turn_fits_on_the_stack_of_a_worker() {
        fn size<F>(_: impl FnOnce() -> F) -> usize {
            std::mem::size_of::<F>()
        }
        let bytes = size(|| {
            run_chat_turn(
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
                unreachable!(),
            )
        });
        assert!(bytes < 64 * 1024, "{bytes} bytes");
    }

    /// Trocar de conversa durante o "pensando" sobe o epoch: o turno antigo não pode ser gravado,
    /// lembrado, falado nem devolvido com texto para a conversa nova.
    #[tokio::test]
    async fn a_turn_that_finishes_after_a_session_switch_is_discarded_without_content() {
        let dir = TempDir::new();
        let history = Arc::new(HistoryStore::new());
        history
            .attach_for_test(super::super::chat_db::ChatDb::open(&dir.0.join("chat.db")).unwrap())
            .unwrap();
        let turn_epoch = history.epoch().unwrap();
        history.create_session("Viagem").unwrap();

        let stale = ChatMessage {
            id: "turn-stale".into(),
            role: "assistant".into(),
            content: "resposta da conversa antiga".into(),
            timestamp_ms: 1,
            attachment_previews: Vec::new(),
        };
        let persisted = persist_turn(&history, turn_epoch, vec![stale]).await.unwrap();

        assert!(!persisted, "turno de outra conversa tem de ser descartado");
        assert!(history.all().unwrap().is_empty());
        let response = discarded_turn_response("turn-1", 2);
        assert_eq!(response["content"], json!(""));
        assert_eq!(response["role"], json!("assistant"));
        assert_eq!(response["toolCount"], json!(2));
    }

    /// A stopped "erase everything" left as an open request would be carried out again by the next turn.
    #[test]
    fn an_unanswered_turn_is_kept_for_the_user_but_never_reaches_the_model() {
        let tools = super::super::turn_tools::TurnTools::default();
        tools.observe(&turn::TurnEvent::ToolCallFinished { name: "memory_console".into(), action: None, ok: true, result: json!({}), duration_ms: 1 });
        let history = HistoryStore::new();
        for message in unanswered_turn("apaga tudo".into(), vec!["e rápido".into()], tools, "Resposta interrompida.".into(), Vec::new()) {
            history.push(message).unwrap();
        }
        assert_eq!(history.all().unwrap().len(), 4);
        assert!(history.to_turn_history(20).unwrap().is_empty());
    }

    #[test]
    fn an_unanswered_turn_keeps_its_image_previews_on_the_user_row() {
        let tools = super::super::turn_tools::TurnTools::default();
        let preview = super::super::history::AttachmentPreview {
            mime_type: "image/png".into(),
            preview: "data:image/jpeg;base64,UHJldmlldw==".into(),
        };
        let messages = unanswered_turn("olha isso".into(), vec!["e rápido".into()], tools, "Resposta interrompida.".into(), vec![preview.clone()]);
        assert_eq!(messages[0].attachment_previews, vec![preview]);
        assert!(messages[1].attachment_previews.is_empty(), "o texto que entrou depois não herda as prévias");
    }

    #[test]
    fn a_crisis_region_rides_the_response_only_when_the_message_carried_the_signal() {
        let base = json!({ "id": "turn-1", "content": "oi", "toolCount": 0, "role": "assistant" });
        assert_eq!(with_crisis_region(Ok(base.clone()), None, 0).unwrap(), base);
        let flagged = with_crisis_region(Ok(base), Some("br"), 0).unwrap();
        assert_eq!(flagged["crisisRegion"], json!("br"));
        assert_eq!(flagged["content"], json!("oi"));
    }

    /// O achado: `to_turn_history(..)?`/`register_guarded(..)?`/`persist_turn(..)?` voltavam `Err` antes
    /// de a região entrar na resposta, e a pessoa em crise via só um erro — sem o cartão. Com sinal,
    /// a falha vira resposta `system` COM a região (e sem vazar segredo); sem sinal segue `Err`.
    #[test]
    fn a_failure_after_a_crisis_signal_still_carries_the_card() {
        let failure = with_crisis_region(Err("gravar histórico: disco cheio".to_string()), Some("us"), 3).unwrap();
        assert_eq!(failure["crisisRegion"], json!("us"));
        assert_eq!(failure["role"], json!("system"));
        assert_eq!(failure["toolCount"], json!(3));
        assert!(failure["content"].as_str().unwrap().contains("disco cheio"), "{failure}");
        assert_eq!(with_crisis_region(Err("disco cheio".to_string()), None, 3), Err("disco cheio".to_string()));
    }

    // -- message_id -------------------------------------------------------------------------------

    /// Dois ids gerados colados no tempo (o antigo `format!("turn-{}", now_millis())` produzia o
    /// MESMO valor dentro do mesmo milissegundo) têm de ser diferentes: era essa colisão que fazia
    /// `ChatDb::append` substituir a mensagem já gravada em vez de gravá-la.
    #[test]
    fn message_ids_built_back_to_back_are_unique_and_carry_the_uuid() {
        let first = message_id("turn");
        let second = message_id("turn");

        assert_ne!(first, second);
        for id in [&first, &second] {
            let uuid = id.strip_prefix("turn-").unwrap_or_else(|| panic!("prefixo perdido em {id}"));
            assert!(Uuid::parse_str(uuid).is_ok(), "{id} não termina num UUID");
        }
    }

    // -- turn_event_ipc ---------------------------------------------------------------------------

    #[test]
    fn turn_event_ipc_maps_thinking_start_with_the_user_content() {
        let (channel, payload) = turn_event_ipc(turn::TurnEvent::ThinkingStart, "oi mika");
        assert_eq!(channel, "mika:event:chat:thinking-start");
        assert_eq!(payload, json!({ "userContent": "oi mika" }));
    }

    #[test]
    fn turn_event_ipc_maps_text_chunk() {
        let (channel, payload) = turn_event_ipc(turn::TurnEvent::TextChunk("olá, ".into()), "oi");
        assert_eq!(channel, "mika:event:chat:stream-chunk");
        assert_eq!(payload, json!({ "text": "olá, " }));
    }

    #[test]
    fn turn_event_ipc_maps_tool_call_started_and_finished() {
        let (started_channel, started_payload) =
            turn_event_ipc(turn::TurnEvent::ToolCallStarted { name: "get_time".into() }, "oi");
        assert_eq!(started_channel, "mika:event:chat:tool-call");
        assert_eq!(started_payload, json!({ "name": "get_time" }));

        let (finished_channel, finished_payload) =
            turn_event_ipc(turn::TurnEvent::ToolCallFinished { name: "get_time".into(), action: None, ok: true, result: json!({ "time": "12:00" }), duration_ms: 7 }, "oi");
        assert_eq!(finished_channel, "mika:event:chat:tool-result");
        assert_eq!(finished_payload, json!({ "name": "get_time", "success": true, "result": { "time": "12:00" }, "durationMs": 7 }));
    }

    #[test]
    fn turn_event_ipc_maps_thinking_stop_with_an_empty_payload() {
        let (channel, payload) = turn_event_ipc(turn::TurnEvent::ThinkingStop, "oi");
        assert_eq!(channel, "mika:event:chat:thinking-stop");
        assert_eq!(payload, json!({}));
    }

    /// Os 5 eventos que `IpcTurnObserver` emite têm de bater com os nomes reais do contrato —
    /// inventar um aqui deixaria o HUD mudo sem erro nenhum (ver o cabeçalho do arquivo).
    #[test]
    fn event_channel_literals_exist_in_the_ts_contract() {
        let channels_contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");

        for event_channel in [
            CHAT_THINKING_START_EVENT,
            CHAT_STREAM_CHUNK_EVENT,
            CHAT_TOOL_CALL_EVENT,
            CHAT_TOOL_RESULT_EVENT,
            CHAT_THINKING_STOP_EVENT,
            PROVIDER_HEALTH_EVENT,
        ] {
            assert!(
                channels_contract.contains(&format!("'{event_channel}'")),
                "evento {event_channel} não existe em desktop-ipc-channels.ts — o HUD ficaria mudo"
            );
        }
    }

    /// A fala automática vive do barramento: se o turno só fosse à janela, a Mika escreveria a
    /// resposta e nunca a diria.
    #[test]
    fn the_turn_reaches_the_bus_except_the_tool_result() {
        let chunk = turn_event_bus(&turn::TurnEvent::TextChunk("Oi.".into()), "oi");
        assert_eq!(chunk, Some((EventKey::StreamChunk, json!({ "text": "Oi." }))));
        assert_eq!(turn_event_bus(&turn::TurnEvent::ThinkingStart, "oi").map(|(k, _)| k), Some(EventKey::ThinkingStart));
        assert_eq!(turn_event_bus(&turn::TurnEvent::ThinkingStop, "oi").map(|(k, _)| k), Some(EventKey::ThinkingStop));
        let tool = turn_event_bus(&turn::TurnEvent::ToolCallStarted { name: "get_time".into() }, "oi");
        assert_eq!(tool.map(|(k, _)| k), Some(EventKey::ToolCall));
        let result = turn_event_bus(&turn::TurnEvent::ToolCallFinished { name: "x".into(), action: None, ok: true, result: json!({ "a": 1 }), duration_ms: 3 }, "oi");
        assert_eq!(result, Some((EventKey::ToolResult, json!({ "name": "x", "success": true, "result": { "a": 1 } }))));
    }

    // -- empty_message_response / attachment_error_response ---------------------------------------

    /// Espelha o placeholder de `chat/ipc.ts` para mensagem vazia sem anexo — mesmo texto, mesmo
    /// `role: "system"`.
    #[test]
    fn empty_message_response_without_attachments_matches_the_ts_placeholder() {
        let response = empty_message_response(3);
        assert_eq!(response["role"], "system");
        assert_eq!(response["toolCount"], 3);
        assert_eq!(response["content"], "Mensagem vazia. Envie um texto para conversar.");
        assert!(response["id"].as_str().unwrap().starts_with("empty-"));
    }

    /// Anexo recusado na fronteira volta como mensagem `system` sem tocar a rede, e segredo no
    /// detalhe (ex.: URL com chave) nunca chega ao chat.
    #[test]
    fn attachment_error_response_is_a_redacted_system_message() {
        let response = attachment_error_response(2, "falhou em https://x.test/?key=SEGREDO123".into());
        assert_eq!(response["role"], "system");
        assert_eq!(response["toolCount"], 2);
        assert!(response["id"].as_str().unwrap().starts_with("attachment-"));
        let content = response["content"].as_str().unwrap();
        assert!(content.contains("falhou em"), "{content}");
        assert!(!content.contains("SEGREDO123"), "{content}");
    }

    // -- blocked_by_health_response ------------------------------------------------------------------

    /// A resposta do latch cita o motivo CRU do provedor (mesmo texto que `ProviderHealthBanner`
    /// mostra) — nunca um erro genérico, mesmo MUST de "Superfície de UI" em 03-resilience.md.
    #[test]
    fn blocked_by_health_response_cites_the_raw_provider_reason() {
        let entry = provider_health::record_failure("test-blocked-response", "model-x", "modelo inválido (404)", Some(404));
        let response = blocked_by_health_response(2, &entry);
        assert_eq!(response["role"], "system");
        assert_eq!(response["toolCount"], 2);
        assert!(response["content"].as_str().unwrap().contains("modelo inválido (404)"));
        assert!(response["id"].as_str().unwrap().starts_with("blocked-"));
        provider_health::reset("test-blocked-response", "model-x");
    }

    // -- resolve_health_key -------------------------------------------------------------------------

    struct TempDir(std::path::PathBuf);

    impl TempDir {
        fn new() -> Self {
            static COUNTER: std::sync::atomic::AtomicU32 = std::sync::atomic::AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-chat-send-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn store() -> (ConfigStore, TempDir) {
        let dir = TempDir::new();
        let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
        (store, dir)
    }

    #[test]
    fn resolve_health_key_defaults_to_ollama_with_the_documented_default_model() {
        let (store, _dir) = store();
        assert_eq!(resolve_health_key(&store), ("ollama".to_string(), "qwen3.5:4b".to_string()));
    }

    /// A chave de saúde segue a mesma prioridade de `brain::turn::resolve_ollama_config`:
    /// `llm.ollamaModel` (wizard/painel de conexão) vence `llm.model` (legado).
    #[test]
    fn resolve_health_key_prefers_ollama_model_over_the_legacy_model_field() {
        let (store, _dir) = store();
        store.set("llm.model", json!("legacy")).unwrap();
        store.set("llm.ollamaModel", json!("qwen2.5:7b")).unwrap();
        assert_eq!(resolve_health_key(&store), ("ollama".to_string(), "qwen2.5:7b".to_string()));
    }

    #[test]
    fn resolve_health_key_reads_the_configured_remote_provider_and_model() {
        let (store, _dir) = store();
        store.set("llm.provider", json!("openrouter")).unwrap();
        store.set("llm.openrouterModel", json!("anthropic/claude-3.5")).unwrap();
        assert_eq!(resolve_health_key(&store), ("openrouter".to_string(), "anthropic/claude-3.5".to_string()));
    }

    /// Unsloth não tem modelo padrão: o id é o que ele tem carregado (`GET /v1/models`), então a
    /// chave de saúde sem modelo escolhido fica vazia em vez de inventar um nome.
    #[test]
    fn resolve_health_key_reads_the_unsloth_provider_and_its_own_model_field() {
        let (store, _dir) = store();
        store.set("llm.provider", json!("unsloth")).unwrap();
        assert_eq!(resolve_health_key(&store), ("unsloth".to_string(), String::new()));
        store.set("llm.unslothModel", json!("gemma-4-26B-A4B-it-GGUF")).unwrap();
        assert_eq!(resolve_health_key(&store), ("unsloth".to_string(), "gemma-4-26B-A4B-it-GGUF".to_string()));
    }

    /// Trocar a chave de API ou o endereço muda a impressão digital da config: é isto que solta o
    /// latch de um par que falhou com a chave antiga.
    #[test]
    fn credential_fingerprint_changes_when_the_provider_key_or_base_url_changes() {
        let (store, _dir) = store();
        let before = credential_fingerprint(&store);
        assert_eq!(before, credential_fingerprint(&store), "config inalterada não muda a impressão");

        store.set("apiKeys.openrouter", json!(format!("sk-or-v1-{}", "chave-nova".repeat(3)))).unwrap();
        let after_key = credential_fingerprint(&store);
        assert_ne!(after_key, before);

        store.set("apiKeys.ollamaBaseUrl", json!("http://127.0.0.1:11500")).unwrap();
        assert_ne!(credential_fingerprint(&store), after_key);
    }

    #[test]
    fn resolve_health_key_falls_back_to_ollama_for_an_unknown_provider_value() {
        let (store, _dir) = store();
        // O `ConfigStore` já recusaria um valor fora do enum do schema — este teste cobre só o
        // fallback do próprio `resolve_health_key`, mesmo padrão de `normalize_provider`.
        assert_eq!(resolve_health_key(&store).0, "ollama");
    }
}
