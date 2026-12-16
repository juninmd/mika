//! `mika-extension.json` v1 (spec em `juninmd/mika-extensions/spec/SPEC.md`): leitura e as regras
//! que o JSON Schema sozinho não garante (permissão da contribuição ⊆ topo, caminho que não sai da
//! pasta, `process:spawn` para stdio). Puro: nada de rede nem disco.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde_json::{json, Value};

pub const MANIFEST_FILE: &str = "mika-extension.json";
const MAX_MANIFEST_BYTES: usize = 64 * 1024;
/// Única contribuição que a Mika instala nesta versão; as outras aparecem como "ainda não suportada".
pub const INSTALLABLE: &[&str] = &["mcp-server"];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Manifest {
    pub schema_version: u32,
    pub id: String,
    pub name: String,
    pub version: String,
    pub mika_api: String,
    #[serde(default)]
    pub description: Option<String>,
    pub author: Author,
    pub license: String,
    pub repository: String,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub checksums: Option<Checksums>,
    pub contributions: Vec<Contribution>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Author {
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Checksums {
    pub algorithm: String,
    pub files: BTreeMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct Contribution {
    pub id: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub title: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub permissions: Vec<String>,
    #[serde(default)]
    pub transport: Option<String>,
    #[serde(default)]
    pub command: Option<String>,
    #[serde(default)]
    pub args: Vec<String>,
    #[serde(default)]
    pub env: BTreeMap<String, String>,
    #[serde(default)]
    pub url: Option<String>,
    #[serde(default)]
    pub secrets: Vec<String>,
}

pub fn parse(bytes: &[u8]) -> Result<Manifest, String> {
    if bytes.len() > MAX_MANIFEST_BYTES {
        return Err(format!("{MANIFEST_FILE} passa de {} KB", MAX_MANIFEST_BYTES / 1024));
    }
    let manifest: Manifest = serde_json::from_slice(bytes).map_err(|e| format!("{MANIFEST_FILE} inválido: {e}"))?;
    validate(&manifest)?;
    Ok(manifest)
}

fn validate(manifest: &Manifest) -> Result<(), String> {
    if manifest.schema_version != 1 {
        return Err(format!("schemaVersion {} desconhecido (a Mika lê a versão 1)", manifest.schema_version));
    }
    if !is_valid_id(&manifest.id) {
        return Err(format!("id '{}' fora do formato publisher.nome", manifest.id));
    }
    if !api_is_compatible(&manifest.mika_api) {
        return Err(format!("mikaApi '{}' não é compatível com a API 1 da Mika", manifest.mika_api));
    }
    if manifest.contributions.is_empty() {
        return Err("a extensão não declara nenhuma contribuição".into());
    }
    super::source::parse_source(&manifest.repository).map_err(|e| format!("repository '{}': {e}", manifest.repository))?;
    validate_checksums(manifest.checksums.as_ref())?;
    manifest.contributions.iter().try_for_each(|c| validate_contribution(c, &manifest.permissions))
}

/// `publisher.nome`, só `[a-z0-9-]`: vira nome de pasta, então nada de `/`, `..` ou maiúscula.
pub fn is_valid_id(id: &str) -> bool {
    let part = |p: &str| !p.is_empty() && p.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-');
    matches!(id.split_once('.'), Some((publisher, name)) if part(publisher) && part(name)) && id.len() <= 64
}

/// A Mika expõe a API 1.x: aceita `^1…`, `~1…`, `1.x`, `>=1…` e `*`.
fn api_is_compatible(range: &str) -> bool {
    let trimmed = range.trim();
    let version = trimmed.trim_start_matches(['^', '~', '>', '=']).trim();
    trimmed == "*" || version.split('.').next() == Some("1")
}

fn validate_checksums(checksums: Option<&Checksums>) -> Result<(), String> {
    let Some(checksums) = checksums else { return Ok(()) };
    if checksums.algorithm != "sha256" {
        return Err(format!("algoritmo de checksum '{}' não suportado (use sha256)", checksums.algorithm));
    }
    for (path, digest) in &checksums.files {
        if !is_safe_relative(path) {
            return Err(format!("checksum aponta para caminho fora da extensão: {path}"));
        }
        if digest.len() != 64 || !digest.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(format!("checksum de {path} não é um sha256 em hex"));
        }
    }
    Ok(())
}

fn validate_contribution(contribution: &Contribution, top: &[String]) -> Result<(), String> {
    if let Some(extra) = contribution.permissions.iter().find(|p| !top.contains(p)) {
        return Err(format!("contribuição '{}' pede '{extra}', que a extensão não declara", contribution.id));
    }
    if contribution.kind != "mcp-server" {
        return Ok(());
    }
    match contribution.transport.as_deref() {
        Some("stdio") if contribution.command.as_deref().is_some_and(|c| !c.trim().is_empty()) => {
            let spawns = contribution.permissions.iter().any(|p| p == "process:spawn");
            spawns.then_some(()).ok_or_else(|| format!("'{}' roda um processo sem declarar process:spawn", contribution.id))
        }
        Some("http") if contribution.url.as_deref().is_some_and(|u| u.starts_with("https://")) => Ok(()),
        _ => Err(format!("mcp-server '{}' sem command (stdio) ou url https (http)", contribution.id)),
    }
}

/// Caminho relativo que não sai da pasta: sem raiz, sem drive do Windows, sem `..`.
pub fn is_safe_relative(path: &str) -> bool {
    !path.is_empty()
        && !path.starts_with(['/', '\\'])
        && !path.contains(':')
        && path.split(['/', '\\']).all(|segment| !segment.is_empty() && segment != "." && segment != "..")
}

/// O que a tela mostra antes de instalar: cada contribuição, se dá para instalar e o comando que roda.
pub fn describe(manifest: &Manifest) -> Value {
    let contributions: Vec<Value> = manifest
        .contributions
        .iter()
        .map(|c| {
            let line = c.command.as_ref().map(|cmd| std::iter::once(cmd.clone()).chain(c.args.iter().cloned()).collect::<Vec<_>>().join(" "));
            json!({
                "id": c.id, "type": c.kind, "title": c.title, "description": c.description,
                "permissions": c.permissions, "installable": INSTALLABLE.contains(&c.kind.as_str()),
                "commandLine": line, "url": c.url, "secrets": c.secrets,
            })
        })
        .collect();
    json!({
        "id": manifest.id, "name": manifest.name, "version": manifest.version,
        "description": manifest.description, "author": manifest.author.name, "license": manifest.license,
        "permissions": manifest.permissions, "contributions": contributions,
        "verified": manifest.checksums.as_ref().is_some_and(|c| !c.files.is_empty()),
    })
}

/// Cópia do manifesto publicado em `juninmd/mika-extensions/extensions/tts-edge`.
#[cfg(test)]
pub(crate) const TEST_MANIFEST: &str = r#"{
  "schemaVersion": 1, "id": "juninmd.tts-edge", "name": "Edge TTS", "version": "1.0.0", "mikaApi": "^1.0.0",
  "author": { "name": "juninmd" }, "license": "MIT", "repository": "github:juninmd/mika-extensions//extensions/tts-edge",
  "permissions": ["process:spawn", "network:speech.platform.bing.com"],
  "contributions": [{
    "id": "tts-edge-server", "type": "mcp-server", "title": "Edge TTS",
    "permissions": ["process:spawn", "network:speech.platform.bing.com"],
    "transport": "stdio", "runtime": "python-uv", "command": "uv", "args": ["run", "--quiet", "python", "server.py"],
    "env": {}, "secrets": [], "provides": ["tts"]
  }]
}"#;

#[cfg(test)]
#[path = "manifest_tests.rs"]
mod tests;
