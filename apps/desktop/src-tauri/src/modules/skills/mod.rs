//! Skills: pacotes de instruções que a Mika carrega sob demanda.
//!
//! Duas origens, uma só lista:
//! - **Locais**: `<app_data>/skills/<nome>/SKILL.md` (front matter `name` + `description`, corpo em
//!   markdown) — [`local`], [`parse`].
//! - **Compartilhadas**: `~/.agents/skills/<nome>/SKILL.md`, a pasta do padrão Agent Skills que
//!   outras ferramentas também leem. Só leitura; uma local de mesmo nome vence — [`local`].
//! - **Plugins**: as skills dos Agent Plugins ligados, como `plugin:<plugin>/<skill>`
//!   (`modules/agent_plugins`).
//! - **MCP**: os `prompts` que servidores MCP conectados anunciam, como `mcp:<servidor>/<prompt>` —
//!   [`mcp_source`].
//!
//! Divulgação progressiva: o prompt do turno leva só `id: descrição` de cada skill
//! ([`prompt_block`]); o corpo só entra na conversa quando o modelo chama a tool `skill`
//! (`action=load`) — [`tool`]. A tela de Skills usa os canais de [`channels`].

mod channels;
mod files;
pub mod learning;
mod local;
mod mcp_source;
pub(crate) mod parse;
mod tool;

use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use serde::Serialize;


pub use channels::modules;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Source {
    Local,
    Shared,
    Plugin { plugin: String },
    Mcp { server: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Entry {
    /// O que `skill load` recebe: o nome (local), `plugin:<plugin>/<skill>` ou `mcp:<servidor>/<prompt>`.
    pub id: String,
    pub name: String,
    pub description: String,
    pub source: Source,
    /// Por que a skill não é usada (SKILL.md inválido). Só existe em skills locais.
    pub error: Option<String>,
}

static ROOT: OnceLock<PathBuf> = OnceLock::new();
static SHARED_ROOT: OnceLock<PathBuf> = OnceLock::new();

/// Guarda as pastas de skills (`<app_data>/skills` e `~/.agents/skills`) para o prompt e a tool,
/// que não têm `AppHandle`.
pub fn arm(app: &tauri::AppHandle) {
    use tauri::Manager;
    match crate::state::app_data_dir(app) {
        Ok(dir) => {
            let _ = ROOT.set(dir.join("skills"));
        }
        Err(error) => log::warn!("skills: não resolveu app_data_dir: {error}"),
    }
    match app.path().home_dir() {
        Ok(home) => {
            let _ = SHARED_ROOT.set(shared_dir(&home));
        }
        Err(error) => log::warn!("skills: não resolveu a pasta pessoal: {error}"),
    }
}

/// `~/.agents/skills`: a pasta que as ferramentas do padrão Agent Skills compartilham.
pub(crate) fn shared_dir(home: &std::path::Path) -> PathBuf {
    home.join(".agents").join("skills")
}

pub(crate) fn root() -> Option<&'static PathBuf> {
    ROOT.get()
}

pub(crate) fn shared_root() -> Option<&'static PathBuf> {
    SHARED_ROOT.get()
}

/// Locais e compartilhadas, com a local vencendo quando as duas têm o mesmo nome.
fn scan_folders(local: Option<&std::path::Path>, shared: Option<&std::path::Path>) -> Vec<Entry> {
    let mut entries = local.map(|root| local::scan(root, Source::Local)).unwrap_or_default();
    let taken: std::collections::HashSet<String> = entries.iter().map(|e| e.id.clone()).collect();
    let extra = shared.map(|root| local::scan(root, Source::Shared)).unwrap_or_default();
    entries.extend(extra.into_iter().filter(|e| !taken.contains(&e.id)));
    entries
}

fn scan_all() -> Vec<Entry> {
    scan_folders(root().map(PathBuf::as_path), shared_root().map(PathBuf::as_path))
}

const PLUGIN_PREFIX: &str = "plugin:";

/// Skills dos plugins ligados. O pacote já foi validado ao carregar, então nenhuma chega com `error`.
fn plugin_entries() -> impl Iterator<Item = Entry> {
    crate::modules::agent_plugins::skills().into_iter().map(|skill| Entry {
        id: format!("{PLUGIN_PREFIX}{}/{}", skill.plugin, skill.name),
        name: skill.name,
        description: skill.description,
        source: Source::Plugin { plugin: skill.plugin },
        error: None,
    })
}

/// Pasta da skill `id` e a origem dela, para quem lê o corpo ou os arquivos de apoio.
fn folder_of(id: &str) -> Result<(PathBuf, &'static str), String> {
    let unknown = || format!("unknown skill '{id}'");
    if let Some((plugin, name)) = id.strip_prefix(PLUGIN_PREFIX).and_then(|rest| rest.split_once('/')) {
        let found = crate::modules::agent_plugins::skills().into_iter().find(|skill| skill.plugin == plugin && skill.name == name);
        return found.map(|skill| (skill.dir, "plugin")).ok_or_else(unknown);
    }
    let roots = [(root(), "local"), (shared_root(), "shared")];
    roots.into_iter().find_map(|(root, source)| Some((local::folder(root?, id)?, source))).ok_or_else(unknown)
}

/// Atualiza o catálogo de prompts MCP (chamado quando a lista de servidores muda).
pub async fn refresh_mcp() {
    mcp_source::refresh().await;
}

const SCAN_TTL: Duration = Duration::from_secs(5);

/// Skills locais, relidas no máximo a cada [`SCAN_TTL`]: o turno monta o prompt toda vez.
fn local_entries() -> Vec<Entry> {
    static CACHE: Mutex<Option<(Instant, Vec<Entry>)>> = Mutex::new(None);
    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, entries)) = cache.as_ref().filter(|(at, _)| at.elapsed() < SCAN_TTL) {
        return entries.clone();
    }
    let entries = scan_all();
    *cache = Some((Instant::now(), entries.clone()));
    entries
}

fn usable(entries: Vec<Entry>) -> impl Iterator<Item = Entry> {
    entries.into_iter().filter(|e| e.error.is_none())
}

const MAX_LISTED: usize = 40;
const MAX_LISTED_DESCRIPTION: usize = 160;

fn line(entry: &Entry) -> String {
    let description: String = entry.description.chars().take(MAX_LISTED_DESCRIPTION).collect();
    format!("- {}: {}", entry.id, description.replace('\n', " "))
}

/// Bloco "Skills" do prompt do turno, ou `None` quando não há nenhuma skill utilizável.
pub fn prompt_block() -> Option<String> {
    let entries: Vec<Entry> = usable(local_entries()).chain(plugin_entries()).chain(usable(mcp_source::cached())).take(MAX_LISTED).collect();
    if entries.is_empty() {
        return None;
    }
    let listed = entries.iter().map(line).collect::<Vec<_>>().join("\n");
    let vars = std::collections::HashMap::from([("skills".to_string(), listed)]);
    match crate::modules::chat::load_prompt_no_handle("brain", "skills-index", &vars) {
        Ok(text) => Some(text),
        Err(error) => {
            log::warn!("skills: prompt indisponível: {error}");
            None
        }
    }
}

/// Lista completa para a tela: locais (inclusive os inválidos) e MCP.
pub(crate) async fn list_all() -> Vec<Entry> {
    scan_all().into_iter().chain(plugin_entries()).chain(mcp_source::refresh().await).collect()
}



#[cfg(test)]
mod tests {
    use super::*;

    fn entry(id: &str, description: &str) -> Entry {
        Entry { id: id.into(), name: id.into(), description: description.into(), source: Source::Local, error: None }
    }

    /// O prompt só lista `id: descrição`: o corpo da skill nunca entra no prompt de todo turno.
    #[test]
    fn the_listing_is_one_short_line_per_skill() {
        let long = format!("first line\n{}", "x".repeat(500));
        let line = line(&entry("git-helper", &long));
        assert!(line.starts_with("- git-helper: first line "));
        assert!(!line.contains('\n'));
        assert!(line.chars().count() < MAX_LISTED_DESCRIPTION + 20);
    }

    #[test]
    fn invalid_skills_never_reach_the_prompt() {
        let broken = Entry { error: Some("bad".into()), ..entry("broken", "") };
        let ids: Vec<_> = usable(vec![entry("ok", "d"), broken]).map(|e| e.id).collect();
        assert_eq!(ids, ["ok"]);
    }

    fn write_skill(root: &std::path::Path, name: &str, description: &str) {
        let dir = root.join(name);
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("SKILL.md"), format!("---\nname: {name}\ndescription: {description}\n---\nbody")).unwrap();
    }

    /// The shared folder adds skills the user already has for other tools, but a Mika skill of the
    /// same name is the one she loads: the user customised it for her.
    #[test]
    fn shared_skills_are_listed_and_a_local_one_of_the_same_name_wins() {
        let tmp = std::env::temp_dir().join(format!("mika-skills-{}", std::process::id()));
        let (local, shared) = (tmp.join("local"), tmp.join("shared"));
        write_skill(&local, "git-helper", "mine");
        write_skill(&shared, "git-helper", "theirs");
        write_skill(&shared, "pdf-tools", "shared one");
        let entries = scan_folders(Some(&local), Some(&shared));
        let got: Vec<_> = entries.iter().map(|e| (e.id.as_str(), e.description.as_str(), e.source.clone())).collect();
        let _ = std::fs::remove_dir_all(&tmp);
        assert_eq!(got, [("git-helper", "mine", Source::Local), ("pdf-tools", "shared one", Source::Shared)]);
    }

    #[test]
    fn the_shared_folder_is_the_agent_skills_one_under_home() {
        assert_eq!(shared_dir(std::path::Path::new("/home/u")), std::path::Path::new("/home/u/.agents/skills"));
    }

    #[test]
    fn the_embedded_prompt_template_has_the_skills_placeholder() {
        let template = include_str!("../../../../prompts/brain/skills-index.md");
        assert!(template.contains("{{skills}}"));
        assert!(template.contains("`skill`"));
    }
}
