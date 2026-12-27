//! Lê um pacote inteiro de uma pasta: manifesto e, nos lugares fixos do padrão, skills, MCP e hooks.
//! Só o manifesto pode recusar o plugin; o resto falha sozinho e vira um [`Issue`].

use std::path::{Path, PathBuf};

use base64::Engine;
use serde_json::Value;

use super::hooks_config::{self, Hooks, HOOKS_FILE};
use super::manifest::{self, Issue, Manifest, SpecVersion, MANIFEST_FILE};
use super::mcp_config::{self, Server, MCP_FILE};
use super::paths::{inside, Roots};
use crate::modules::skills::parse as skill_file;

const MAX_JSON_BYTES: u64 = 1024 * 1024;
const MAX_ICON_BYTES: u64 = 512 * 1024;
const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Skill {
    pub name: String,
    pub description: String,
    pub dir: PathBuf,
}

#[derive(Debug, Clone)]
pub struct Package {
    pub roots: Roots,
    pub manifest: Manifest,
    pub skills: Vec<Skill>,
    pub servers: Vec<Server>,
    pub hooks: Hooks,
    pub issues: Vec<Issue>,
}

fn read_capped(path: &Path, max: u64) -> Result<Vec<u8>, String> {
    let size = std::fs::metadata(path).map_err(|e| e.to_string())?;
    if !size.is_file() {
        return Err("não é um arquivo".into());
    }
    if size.len() > max {
        return Err(format!("passa de {} KB", max / 1024));
    }
    std::fs::read(path).map_err(|e| e.to_string())
}

/// `Ok(None)` = o pacote não tem esse componente, o que é normal.
fn component_json(roots: &Roots, file: &str) -> Result<Option<Value>, String> {
    let Some(path) = inside(&roots.root, file)? else { return Ok(None) };
    let bytes = read_capped(&path, MAX_JSON_BYTES).map_err(|e| format!("{file}: {e}"))?;
    serde_json::from_slice(&bytes).map(Some).map_err(|e| format!("{file} não é JSON válido: {e}"))
}

fn skill(roots: &Roots, folder: &str) -> Option<Result<Skill, String>> {
    let relative = format!("skills/{folder}");
    let listed = std::fs::read_dir(roots.root.join(&relative)).ok()?;
    // Comparado pelo nome gravado: num disco sem caixa, `skill.md` também abriria como `SKILL.md`.
    if !listed.flatten().any(|entry| entry.file_name() == "SKILL.md") {
        return None;
    }
    let parsed = inside(&roots.root, &format!("{relative}/SKILL.md")).and_then(|file| {
        file.filter(|file| file.is_file()).ok_or("SKILL.md não é um arquivo")?;
        let dir = inside(&roots.root, &relative)?.ok_or("pasta da skill sumiu")?;
        if folder.contains("--") {
            return Err("nome de skill não pode ter hífens seguidos".into());
        }
        let skill = skill_file::read_as(folder, &dir)?;
        Ok(Skill { name: skill.name, description: skill.description, dir })
    });
    Some(parsed)
}

fn skills(roots: &Roots, issues: &mut Vec<Issue>) -> Vec<Skill> {
    let dir = match inside(&roots.root, "skills") {
        Ok(None) => return Vec::new(),
        Ok(Some(dir)) if dir.is_dir() => dir,
        Ok(Some(_)) => {
            issues.push(Issue::new("skill", None, "skills não é uma pasta"));
            return Vec::new();
        }
        Err(error) => {
            issues.push(Issue::new("skill", None, error));
            return Vec::new();
        }
    };
    let mut folders: Vec<String> = std::fs::read_dir(dir).into_iter().flatten().flatten().filter_map(|e| e.file_name().into_string().ok()).collect();
    folders.sort();
    let mut found = Vec::new();
    for folder in folders {
        match skill(roots, &folder) {
            Some(Ok(skill)) => found.push(skill),
            Some(Err(error)) => issues.push(Issue::new("skill", folder, error)),
            None => {}
        }
    }
    found
}

fn servers(roots: &Roots, spec: SpecVersion, issues: &mut Vec<Issue>) -> Vec<Server> {
    let parsed = component_json(roots, MCP_FILE).and_then(|doc| doc.map(|doc| mcp_config::parse(&doc, spec, roots)).transpose());
    take(parsed, "mcp", issues).unwrap_or_default()
}

fn hooks(roots: &Roots, spec: SpecVersion, issues: &mut Vec<Issue>) -> Hooks {
    if spec == SpecVersion::V1_0 {
        if roots.root.join(HOOKS_FILE).exists() {
            issues.push(Issue::new("hook", None, "hooks.json só existe a partir da versão 1.1.0; foi ignorado"));
        }
        return Hooks::new();
    }
    let parsed = component_json(roots, HOOKS_FILE).and_then(|doc| doc.map(|doc| hooks_config::parse(&doc, spec, roots)).transpose());
    take(parsed, "hook", issues).unwrap_or_default()
}

fn take<T>(parsed: Result<Option<(T, Vec<Issue>)>, String>, component: &'static str, issues: &mut Vec<Issue>) -> Option<T> {
    match parsed {
        Ok(None) => None,
        Ok(Some((value, found))) => {
            issues.extend(found);
            Some(value)
        }
        Err(error) => {
            issues.push(Issue::new(component, None, error));
            None
        }
    }
}

pub fn load(root: &Path, data: &Path) -> Result<Package, String> {
    let roots = Roots::prepare(root, data)?;
    let file = inside(&roots.root, MANIFEST_FILE)?.ok_or("esta pasta não é um Agent Plugin: falta o plugin.json")?;
    let bytes = read_capped(&file, MAX_JSON_BYTES).map_err(|e| format!("{MANIFEST_FILE}: {e}"))?;
    let (manifest, mut issues) = manifest::parse(&bytes)?;
    let skills = skills(&roots, &mut issues);
    let servers = servers(&roots, manifest.spec, &mut issues);
    let hooks = hooks(&roots, manifest.spec, &mut issues);
    Ok(Package { roots, manifest, skills, servers, hooks, issues })
}

impl Package {
    /// `assets/icon.png` pronto para `<img src>`. Só PNG; ícone ruim é como não ter ícone.
    pub fn icon(&self) -> Option<String> {
        let path = inside(&self.roots.root, "assets/icon.png").ok()??;
        let bytes = read_capped(&path, MAX_ICON_BYTES).ok()?;
        bytes.starts_with(PNG_SIGNATURE).then(|| format!("data:image/png;base64,{}", base64::engine::general_purpose::STANDARD.encode(bytes)))
    }
}

#[cfg(test)]
#[path = "package_tests.rs"]
mod tests;
