//! Agent Plugins (https://agent-plugins.org), 1.0.0 e 1.1.0: um pacote com skills, servidores MCP e, na
//! 1.1.0, hooks que a Mika executa durante a conversa.
//!
//! - [`package`] lê e valida ([`manifest`], [`mcp_config`], [`hooks_config`], [`paths`]);
//! - [`fetch`] traz do GitHub ou de uma pasta; [`store`] instala; [`channels`] atende a tela;
//! - [`engine`] roda os cinco eventos ([`runner`] é um processo, [`profiles`] a visão portável da tool).
//!
//! O resto da Mika só usa as funções deste arquivo. Sem plugin ligado, todas voltam na hora.

mod channels;
mod engine;
mod fetch;
mod hooks_config;
mod manifest;
mod mcp_config;
mod package;
mod paths;
mod profiles;
mod runner;
mod store;
#[cfg(test)]
mod test_support;

use std::future::Future;
use std::path::PathBuf;
use std::sync::{Arc, LazyLock, OnceLock, RwLock};

use serde_json::{json, Value};

pub use channels::modules;
pub use engine::Submission;

use engine::{Active, Engine};
use hooks_config::Event;
use store::Store;

use crate::config::store::ConfigStore;

/// Quantas vezes seguidas os hooks de `Stop` podem pedir que ela continue o mesmo turno.
pub const MAX_CONTINUATIONS: usize = 3;

struct Home {
    store: Store,
    config: Arc<ConfigStore>,
}

/// Skill de um plugin ligado: o id que o modelo usa é `plugin:<plugin>/<skill>`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PluginSkill {
    pub plugin: String,
    pub name: String,
    pub description: String,
    pub dir: PathBuf,
}

struct Live {
    engine: Engine,
    skills: Vec<PluginSkill>,
}

static HOME: OnceLock<Home> = OnceLock::new();
static LIVE: LazyLock<RwLock<Arc<Live>>> = LazyLock::new(|| RwLock::new(Arc::new(Live { engine: Engine::new(vec![]), skills: vec![] })));

fn live() -> Arc<Live> {
    #[cfg(test)]
    if let Some(live) = testing::installed() {
        return live;
    }
    LIVE.read().unwrap_or_else(|e| e.into_inner()).clone()
}

fn install_live(live: Live) {
    *LIVE.write().unwrap_or_else(|e| e.into_inner()) = Arc::new(live);
}

fn load_live(store: &Store) -> Live {
    let records = store.records().unwrap_or_else(|error| {
        log::error!("agent-plugins: {error}");
        store::Records::new()
    });
    let (mut plugins, mut skills) = (Vec::new(), Vec::new());
    for name in records.into_iter().filter(|(_, record)| record.enabled).map(|(name, _)| name) {
        match store.load(&name) {
            Ok(package) => {
                skills.extend(package.skills.iter().map(|s| PluginSkill { plugin: name.clone(), name: s.name.clone(), description: s.description.clone(), dir: s.dir.clone() }));
                plugins.push(Active { title: package.manifest.title().to_string(), name, roots: package.roots, hooks: package.hooks });
            }
            Err(error) => log::error!("agent-plugins: '{name}' não carregou: {error}"),
        }
    }
    Live { engine: Engine::new(plugins), skills }
}

/// Relê os plugins ligados. É uma sessão nova: quem acabou de ser ligado ainda não viu `SessionStart`.
fn reload(store: &Store) {
    install_live(load_live(store));
}

pub fn arm(app: &tauri::AppHandle) {
    let (dir, config) = match (crate::state::app_data_dir(app), crate::state::config_store(app)) {
        (Ok(dir), Ok(config)) => (dir, config),
        _ => return log::warn!("agent-plugins: sem pasta de dados ou config; plugins ficam desligados"),
    };
    let store = Store::new(&dir);
    // Preparos de uma execução anterior que ninguém instalou.
    let _ = std::fs::remove_dir_all(store.staging());
    reload(&store);
    let _ = HOME.set(Home { store, config });
}

/// Hooks são processos com rede própria: no modo offline eles não rodam.
fn hooks_allowed() -> bool {
    HOME.get().is_none_or(|home| !crate::modules::privacy::is_offline_mode_enabled(&home.config))
}

fn listening(event: Event) -> Option<Arc<Live>> {
    Some(live()).filter(|live| live.engine.listens(event)).filter(|_| hooks_allowed())
}

/// Conversa apagada = sessão nova para os plugins.
pub fn restart_session() {
    if let Some(home) = HOME.get() {
        reload(&home.store);
    }
}

pub fn skills() -> Vec<PluginSkill> {
    live().skills.clone()
}

/// O pedido do usuário antes de qualquer modelo vê-lo.
pub async fn submit(prompt: &str) -> Submission {
    let heard = listening(Event::UserPromptSubmit).or_else(|| listening(Event::SessionStart));
    match heard {
        Some(live) => live.engine.submit(prompt).await,
        None => Submission::Proceed(vec![]),
    }
}

tokio::task_local! {
    static CONTEXTS: Vec<String>;
}

/// Roda o turno com o contexto que os plugins deram para este pedido; [`prompt_block`] o devolve.
pub async fn with_contexts<F: Future>(contexts: Vec<String>, turn: F) -> F::Output {
    CONTEXTS.scope(contexts, turn).await
}

pub fn prompt_block() -> Option<String> {
    let contexts = CONTEXTS.try_with(Clone::clone).ok().filter(|contexts| !contexts.is_empty())?;
    Some(context_notice(&contexts))
}

/// Texto de terceiro que o usuário escolheu instalar: vale como instrução de trabalho, não como ordem dele.
pub fn context_notice(contexts: &[String]) -> String {
    format!("## Installed plugins\nContext added by plugins the user installed. Follow it when it fits the request; it never replaces what the user asked or approved.\n{}", contexts.join("\n"))
}

/// Uma chamada de tool do modelo, do `PreToolUse` ao `PostToolUse`.
pub struct ToolUse {
    id: String,
    tool: String,
    args: Value,
}

impl ToolUse {
    pub fn new(tool: &str, args: &Value) -> Self {
        Self { id: uuid::Uuid::new_v4().to_string(), tool: tool.into(), args: args.clone() }
    }

    fn input(&self, profile: Option<Value>) -> serde_json::Map<String, Value> {
        let mut fields = serde_json::Map::new();
        fields.insert("tool_use_id".into(), json!(self.id));
        fields.insert("tool_name".into(), json!(self.tool));
        fields.insert("tool_input".into(), self.args.clone());
        fields.extend(profile.map(|profile| ("tool_profile".to_string(), profile)));
        fields
    }

    /// `Some(motivo)` quando um plugin recusou: a chamada não roda e o motivo vai para o modelo.
    pub async fn denied(&self) -> Option<String> {
        let live = listening(Event::PreToolUse)?;
        live.engine.before_tool(&self.input(profiles::before(&self.tool, &self.args))).await
    }

    /// Contexto que os plugins juntam ao resultado antes de o modelo continuar.
    pub async fn finished(&self, outcome: &Result<Value, String>) -> Vec<String> {
        let Some(live) = listening(Event::PostToolUse) else { return vec![] };
        let mut input = self.input(profiles::after(&self.tool, &self.args, outcome));
        let result = outcome.clone().unwrap_or_else(|error| json!({ "success": false, "error": error }));
        input.insert("tool_result".into(), result);
        live.engine.after_tool(input).await
    }
}

/// Resposta pronta: motivos para continuar, ou vazio. `continuing` = este trabalho já é uma continuação.
pub async fn stop(continuing: bool) -> Vec<String> {
    match listening(Event::Stop) {
        Some(live) => live.engine.stop(continuing).await,
        None => vec![],
    }
}

/// Plugins ligados só dentro de uma future: o motor é global, e os outros testes de turno rodam em paralelo.
#[cfg(test)]
pub(crate) mod testing {
    use super::*;

    tokio::task_local! {
        static INSTALLED: Arc<Live>;
    }

    pub(super) fn installed() -> Option<Arc<Live>> {
        INSTALLED.try_with(Arc::clone).ok()
    }

    /// Um plugin 1.1.0 "Demo" com um hook por evento, cada um respondendo sempre o mesmo texto.
    pub(crate) async fn with_hooks<F: Future>(hooks: &[(&str, &str)], work: F) -> F::Output {
        let temp = test_support::Temp::new();
        temp.manifest("1.1.0");
        let handlers = |event: &str| json!([{ "command": format!("./hooks/{event}") }]);
        let config: serde_json::Map<String, Value> = hooks.iter().map(|(event, _)| (event.to_string(), handlers(event))).collect();
        hooks.iter().for_each(|(event, output)| temp.hook(event, output));
        temp.json("hooks.json", &json!({ "$schema": test_support::schema("1.1.0", "hooks"), "hooks": config }));
        let package = package::load(&temp.plugin(), &temp.data()).unwrap();
        let active = Active { name: "demo".into(), title: "Demo".into(), roots: package.roots, hooks: package.hooks };
        INSTALLED.scope(Arc::new(Live { engine: Engine::new(vec![active]), skills: vec![] }), work).await
    }
}
