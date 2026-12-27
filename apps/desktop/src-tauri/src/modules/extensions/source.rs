//! De onde a extensão vem: um repositório do GitHub, sempre fixado num commit. A tela mostra o
//! manifesto daquele SHA e a instalação baixa exatamente o mesmo SHA — um push no meio não muda o
//! que o usuário aprovou.

use std::time::Duration;

use serde::Deserialize;

use crate::config::store::ConfigStore;

const NETWORK_TAG: &str = "extensions:github";
const TIMEOUT: Duration = Duration::from_secs(30);
const MAX_FILES: usize = 200;
const MAX_TOTAL_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Source {
    pub owner: String,
    pub repo: String,
    pub reference: String,
    /// Pasta da extensão dentro do repositório (`""` = raiz).
    pub subdir: String,
}

/// Aceita `owner/repo`, `github:owner/repo//pasta` (o `repository` do manifesto) e a URL do
/// GitHub, com ou sem `/tree/<ref>/<pasta>`.
pub fn parse_source(input: &str) -> Result<Source, String> {
    let text = input.trim().trim_end_matches('/');
    let text = text.strip_prefix("github:").or_else(|| text.strip_prefix("https://github.com/")).unwrap_or(text);
    let (repo_part, subdir) = text.split_once("//").unwrap_or((text, ""));
    let mut parts = repo_part.split('/');
    let (owner, repo) = (parts.next().unwrap_or(""), parts.next().unwrap_or("").trim_end_matches(".git"));
    let rest: Vec<&str> = parts.collect();
    let (reference, tree_dir) = match rest.as_slice() {
        [] => ("HEAD".to_string(), String::new()),
        ["tree", reference, dir @ ..] => (reference.to_string(), dir.join("/")),
        _ => return Err("use owner/repo ou o link do GitHub".into()),
    };
    let subdir = if subdir.is_empty() { tree_dir } else { subdir.trim_matches('/').to_string() };
    let name_ok = |s: &str| !s.is_empty() && s.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.')) && s != "..";
    if !name_ok(owner) || !name_ok(repo) || !name_ok(&reference) {
        return Err("repositório inválido: use owner/repo ou o link do GitHub".into());
    }
    if !subdir.is_empty() && !super::manifest::is_safe_relative(&subdir) {
        return Err("pasta da extensão inválida".into());
    }
    Ok(Source { owner: owner.into(), repo: repo.into(), reference, subdir })
}

impl Source {
    pub fn label(&self) -> String {
        let base = format!("{}/{}", self.owner, self.repo);
        if self.subdir.is_empty() { base } else { format!("{base}//{}", self.subdir) }
    }

    fn in_extension(&self, path: &str) -> String {
        if self.subdir.is_empty() { path.to_string() } else { format!("{}/{path}", self.subdir) }
    }

    pub fn raw_url(&self, sha: &str, path: &str) -> String {
        // Só o que mudaria o sentido da URL: o resto o cliente HTTP já codifica.
        let path = self.in_extension(path).replace('%', "%25").replace('#', "%23").replace('?', "%3F");
        format!("https://raw.githubusercontent.com/{}/{}/{sha}/{path}", self.owner, self.repo)
    }
}

pub fn is_commit_sha(value: &str) -> bool {
    value.len() == 40 && value.chars().all(|c| c.is_ascii_hexdigit())
}

async fn get(store: &ConfigStore, url: &str, accept: &str) -> Result<Vec<u8>, String> {
    crate::modules::privacy::assert_network_allowed(store, url, NETWORK_TAG)?;
    let response = crate::modules::privacy::fixed_endpoint_client()
        .get(url)
        .header(reqwest::header::USER_AGENT, "mika-desktop")
        .header(reqwest::header::ACCEPT, accept)
        .timeout(TIMEOUT)
        .send()
        .await
        .map_err(|e| format!("GitHub não respondeu: {e}"))?;
    if !response.status().is_success() {
        return Err(format!("GitHub respondeu HTTP {} para {url}", response.status().as_u16()));
    }
    response.bytes().await.map(|b| b.to_vec()).map_err(|e| format!("download cortado: {e}"))
}

/// Resolve branch/tag/HEAD para o SHA do commit (`application/vnd.github.sha` devolve só o hash).
pub async fn resolve_sha(store: &ConfigStore, source: &Source) -> Result<String, String> {
    let url = format!("https://api.github.com/repos/{}/{}/commits/{}", source.owner, source.repo, source.reference);
    let sha = String::from_utf8_lossy(&get(store, &url, "application/vnd.github.sha").await?).trim().to_string();
    is_commit_sha(&sha).then_some(sha).ok_or_else(|| "GitHub não devolveu um SHA de commit".into())
}

pub async fn fetch_file(store: &ConfigStore, source: &Source, sha: &str, path: &str) -> Result<Vec<u8>, String> {
    get(store, &source.raw_url(sha, path), "*/*").await
}

#[derive(Debug, Clone, Deserialize)]
pub struct TreeEntry {
    pub path: String,
    /// Modo do git: `100755` = executável, `120000` = link simbólico.
    #[serde(default)]
    pub mode: String,
    #[serde(rename = "type")]
    pub kind: String,
    #[serde(default)]
    pub size: u64,
}

#[derive(Debug, Deserialize)]
pub struct Tree {
    pub tree: Vec<TreeEntry>,
    #[serde(default)]
    pub truncated: bool,
}

/// Entradas da pasta do pacote, com caminho relativo a ela; recusa pacote grande demais.
pub fn package_entries(source: &Source, tree: &Tree) -> Result<Vec<TreeEntry>, String> {
    if tree.truncated {
        return Err("repositório grande demais para listar; publique a extensão numa pasta menor".into());
    }
    let prefix = if source.subdir.is_empty() { String::new() } else { format!("{}/", source.subdir) };
    let files: Vec<&TreeEntry> = tree.tree.iter().filter(|e| e.kind == "blob" && e.path.starts_with(&prefix)).collect();
    let total: u64 = files.iter().map(|e| e.size).sum();
    if files.len() > MAX_FILES || total > MAX_TOTAL_BYTES {
        return Err(format!("a extensão passa do limite de {MAX_FILES} arquivos ou {} MB", MAX_TOTAL_BYTES / 1024 / 1024));
    }
    let relative = |entry: &TreeEntry| TreeEntry { path: entry.path[prefix.len()..].to_string(), ..entry.clone() };
    Ok(files.into_iter().map(relative).filter(|e| super::manifest::is_safe_relative(&e.path)).collect())
}

pub async fn list_entries(store: &ConfigStore, source: &Source, sha: &str) -> Result<Vec<TreeEntry>, String> {
    let url = format!("https://api.github.com/repos/{}/{}/git/trees/{sha}?recursive=1", source.owner, source.repo);
    let tree: Tree = serde_json::from_slice(&get(store, &url, "application/vnd.github+json").await?).map_err(|e| format!("árvore do GitHub ilegível: {e}"))?;
    package_entries(source, &tree)
}

#[cfg(test)]
#[path = "source_tests.rs"]
mod tests;
