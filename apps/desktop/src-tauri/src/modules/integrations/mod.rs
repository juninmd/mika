//! Integrações com o mundo de fora da janela: API local em loopback, webhooks assinados, pontes de
//! chat (Telegram e Discord com o bot do próprio usuário) e delegação de código a agentes ACP.
//! Tudo nasce desligado; a aba "Integrações" liga cada uma. Configuração em `integrations.json`.

pub mod acp;
mod api_server;
mod channels;
pub(crate) mod delegate_tool;
mod discord;
pub mod ongoing_code;
mod photos;
pub mod plugin_test;
mod project_memory;
pub mod settings;
mod session_search_tool;
mod telegram;
pub(crate) mod telegram_approval;
mod webhooks;

use std::collections::HashMap;
use std::sync::{Arc, Mutex};

use serde_json::json;
use tauri::AppHandle;

use crate::feature_registry::{self, FeatureRegistration};
use crate::native::NativeModule;

pub const INTEGRATIONS_PLUGIN_ID: &str = "mika.integrations";

static BRIDGES: Mutex<Option<HashMap<&'static str, tauri::async_runtime::JoinHandle<()>>>> = Mutex::new(None);

fn tab() -> serde_json::Value {
    json!({
        "tabId": "integrations",
        "tabLabel": "settings.integrations.tab.label",
        "tabIcon": "Webhook",
        "tabGroup": "settings.mcp.tab.group",
        "tabDescription": "settings.integrations.tab.description",
        "accentColor": "cyan",
        "component": "IntegrationsPanel",
        "groups": [{ "title": "settings.integrations.tab.label", "component": "IntegrationsPanel", "groupPrefix": "integrations", "columns": 1, "fields": [] }],
    })
}

fn acp_tab() -> serde_json::Value {
    json!({
        "tabId": "acp",
        "tabLabel": "settings.acp.tab.label",
        "tabIcon": "Terminal",
        "tabGroup": "settings.mcp.tab.group",
        "tabDescription": "settings.acp.tab.description",
        "accentColor": "cyan",
        "component": "AcpPanel",
        "groups": [{ "title": "settings.acp.tab.label", "component": "AcpPanel", "groupPrefix": "acp", "columns": 1, "fields": [] }],
    })
}

pub fn modules() -> Vec<Box<dyn NativeModule>> {
    feature_registry::shared().register(INTEGRATIONS_PLUGIN_ID, FeatureRegistration { enabled: true, settings: vec![tab(), acp_tab()], ..Default::default() });
    vec![Box::new(channels::IntegrationsModule)]
}

fn ask_for(app: &AppHandle) -> api_server::Ask {
    let app = app.clone();
    Arc::new(move |message| {
        let app = app.clone();
        Box::pin(async move { crate::modules::chat::send_external(&app, "api", &message).await.map(|reply| reply.text) })
    })
}

/// (Re)aplica o arquivo: API ligada/desligada, pontes reiniciadas com os tokens atuais.
pub async fn apply(app: &AppHandle) -> Result<(), String> {
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let store = crate::state::config_store(app)?;
    let current = settings::load(&dir, &store);
    let port = (current.api.enabled && !current.api.token.is_empty()).then_some(current.api.port);
    let api = api_server::restart(port, current.api.token.clone(), ask_for(app)).await;
    let mut bridges = BRIDGES.lock().unwrap_or_else(|e| e.into_inner());
    for (_, task) in bridges.take().unwrap_or_default() {
        task.abort();
    }
    let mut running = HashMap::new();
    if current.telegram.enabled && !current.telegram.token.is_empty() {
        running.insert("telegram", tauri::async_runtime::spawn(telegram::run(app.clone(), current.telegram.clone())));
    }
    if current.discord.enabled && !current.discord.token.is_empty() {
        running.insert("discord", tauri::async_runtime::spawn(discord::run(app.clone(), current.discord.clone())));
    }
    *bridges = Some(running);
    api
}

/// Procura CLIs de agentes no PC, configura os que faltam (se a detecção estiver ligada) e devolve
/// a visão da UI com o que foi achado. As pontes e a API não são reiniciadas: nada delas muda aqui.
pub(crate) async fn detect_agents(app: &AppHandle) -> Result<serde_json::Value, String> {
    let mut detected = tokio::task::spawn_blocking(acp::detect::scan).await.map_err(|e| e.to_string())?;
    let dir = crate::state::app_data_dir(app).map_err(|e| e.to_string())?;
    let store = crate::state::config_store(app)?;
    let mut current = settings::load(&dir, &store);
    if acp::detect::configure(&mut current, &detected) {
        settings::save(&dir, &store, &current)?;
        log::info!("agentes ACP detectados e configurados: {}", current.acp_agents.len());
    }
    acp::detect::link(&current, &mut detected);
    let mut view = settings::describe(&current);
    view["acpDetected"] = json!(detected);
    Ok(view)
}

/// Boot: agentes de código detectados, tool de delegação, entregador de webhooks e o que estiver ligado no arquivo.
pub fn arm(app: &AppHandle) {
    delegate_tool::register(app.clone());
    session_search_tool::register(app.clone());
    webhooks::spawn_dispatcher(app.clone());
    let app = app.clone();
    let boot = app.clone();
    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = project_memory::remember_past(&boot) {
            log::warn!("pastas de projeto já usadas não entraram na memória: {error}");
        }
    });
    tauri::async_runtime::spawn(async move {
        if let Err(error) = detect_agents(&app).await {
            log::warn!("detecção de agentes ACP: {error}");
        }
        if let Err(error) = apply(&app).await {
            log::warn!("integrações: {error}");
        }
    });
}

/// Desliga tudo do ACP no encerramento do app: sessões vivas e processos registrados.
pub async fn shutdown_acp(app: &AppHandle) {
    acp::shutdown_all(app).await;
}
