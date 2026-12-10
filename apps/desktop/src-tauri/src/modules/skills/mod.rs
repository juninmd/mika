//! Skills: pacotes de instruções que a Mika carrega sob demanda.
//!
//! Duas origens, uma só lista:
//! - **Locais**: `<app_data>/skills/<nome>/SKILL.md` (front matter `name` + `description`, corpo em
//!   markdown) — [`local`], [`parse`].
//! - **MCP**: os `prompts` que servidores MCP conectados anunciam, como `mcp:<servidor>/<prompt>` —
//!   [`mcp_source`].
//!
//! Divulgação progressiva: o prompt do turno leva só `id: descrição` de cada skill
//! ([`prompt_block`]); o corpo só entra na conversa quando o modelo chama a tool `skill`
//! (`action=load`) — [`tool`]. A tela de Skills usa os canais de [`channels`].

mod channels;
mod local;
mod mcp_source;
mod parse;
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
    Mcp { server: String },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Entry {
    /// O que `skill load` recebe: o nome (local) ou `mcp:<servidor>/<prompt>`.
    pub id: String,
    pub name: String,
    pub description: String,
    pub source: Source,
    /// Por que a skill não é usada (SKILL.md inválido). Só existe em skills locais.
    pub error: Option<String>,
}

static ROOT: OnceLock<PathBuf> = OnceLock::new();

/// Guarda a pasta de skills (`<app_data>/skills`) para o prompt e a tool, que não têm `AppHandle`.
pub fn arm(app: &tauri::AppHandle) {
    match crate::state::app_data_dir(app) {
        Ok(dir) => {
            let _ = ROOT.set(dir.join("skills"));
        }
        Err(error) => log::warn!("skills: não resolveu app_data_dir: {error}"),
    }
}

pub(crate) fn root() -> Option<&'static PathBuf> {
    ROOT.get()
}

/// Atualiza o catálogo de prompts MCP (chamado quando a lista de servidores muda).
pub async fn refresh_mcp() {
    mcp_source::refresh().await;
}

const SCAN_TTL: Duration = Duration::from_secs(5);

/// Skills locais, relidas no máximo a cada [`SCAN_TTL`]: o turno monta o prompt toda vez.
fn local_entries() -> Vec<Entry> {
    static CACHE: Mutex<Option<(Instant, Vec<Entry>)>> = Mutex::new(None);
    let Some(root) = root() else { return Vec::new() };
    let mut cache = CACHE.lock().unwrap_or_else(|e| e.into_inner());
    if let Some((_, entries)) = cache.as_ref().filter(|(at, _)| at.elapsed() < SCAN_TTL) {
        return entries.clone();
    }
    let entries = local::scan(root);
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
    let entries: Vec<Entry> = usable(local_entries()).chain(usable(mcp_source::cached())).take(MAX_LISTED).collect();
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
    local::scan(root().map(PathBuf::as_path).unwrap_or(std::path::Path::new("")))
        .into_iter()
        .chain(mcp_source::refresh().await)
        .collect()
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

    #[test]
    fn the_embedded_prompt_template_has_the_skills_placeholder() {
        let template = include_str!("../../../../prompts/brain/skills-index.md");
        assert!(template.contains("{{skills}}"));
        assert!(template.contains("`skill`"));
    }
}
