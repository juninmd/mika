//! Traz um pacote para uma pasta de preparo. A tela descreve ESTA cópia e a instalação promove a mesma,
//! então um push no repositório ou uma edição na pasta de origem não muda o que o usuário aprovou.

use std::collections::BTreeMap;
use std::path::{Component, Path, PathBuf};

use futures::{StreamExt, TryStreamExt};

use crate::config::store::ConfigStore;
use crate::modules::extensions::source::{self, TreeEntry};

const MAX_FILES: usize = 2000;
const MAX_BYTES: u64 = 100 * 1024 * 1024;
const MAX_DEPTH: usize = 32;
const PARALLEL_DOWNLOADS: usize = 8;
const GIT_EXECUTABLE: &str = "100755";
const GIT_SYMLINK: &str = "120000";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Origin {
    pub label: String,
    /// Commit do GitHub; pasta local não tem.
    pub sha: Option<String>,
}

pub async fn stage(store: &ConfigStore, input: &str, target: &Path) -> Result<Origin, String> {
    let input = input.trim();
    if Path::new(input).is_absolute() {
        let (from, to) = (PathBuf::from(input), target.to_path_buf());
        return tokio::task::spawn_blocking(move || copy_local(&from, &to)).await.map_err(|e| e.to_string())?;
    }
    from_github(store, input, target).await
}

async fn from_github(store: &ConfigStore, input: &str, target: &Path) -> Result<Origin, String> {
    let src = source::parse_source(input).map_err(|error| format!("{error}; ou o caminho completo de uma pasta"))?;
    let sha = source::resolve_sha(store, &src).await?;
    let entries = source::list_entries(store, &src, &sha).await?;
    if !entries.iter().any(|entry| entry.path == super::manifest::MANIFEST_FILE) {
        return Err(format!("{} não tem plugin.json na raiz; aponte para a pasta do plugin", src.label()));
    }
    let (src_ref, sha_ref) = (&src, sha.as_str());
    let files: Vec<(TreeEntry, Vec<u8>)> = futures::stream::iter(entries)
        .map(|entry| async move { source::fetch_file(store, src_ref, sha_ref, &entry.path).await.map(|bytes| (entry, bytes)) })
        .buffer_unordered(PARALLEL_DOWNLOADS)
        .try_collect()
        .await?;
    write_tree(files, target)?;
    Ok(Origin { label: src.label(), sha: Some(sha) })
}

/// `a/b` + `../c` → `a/c`; `None` quando o link sai do pacote.
fn link_target(link: &str, target: &str) -> Option<String> {
    let base = Path::new(link).parent()?.join(target.trim());
    let mut parts: Vec<&str> = Vec::new();
    for part in base.components() {
        match part {
            Component::Normal(name) => parts.push(name.to_str()?),
            Component::CurDir => {}
            Component::ParentDir => {
                parts.pop()?;
            }
            _ => return None,
        }
    }
    Some(parts.join("/"))
}

/// Link do git vira cópia do alvo: criar link no Windows pede privilégio, e um que sai do pacote não entra.
/// O teto vale para o pacote já expandido: muitos links para um arquivo grande encheriam a memória.
fn resolve_links(files: Vec<(TreeEntry, Vec<u8>)>) -> Result<BTreeMap<String, (bool, Vec<u8>)>, String> {
    let (links, plain): (Vec<_>, Vec<_>) = files.into_iter().partition(|(entry, _)| entry.mode == GIT_SYMLINK);
    let mut out: BTreeMap<String, (bool, Vec<u8>)> = plain.into_iter().map(|(entry, bytes)| (entry.path, (entry.mode == GIT_EXECUTABLE, bytes))).collect();
    let mut copies = Vec::new();
    let mut total = Total { files: out.len(), bytes: out.values().map(|(_, bytes)| bytes.len() as u64).sum() };
    for (entry, bytes) in &links {
        let Some(target) = std::str::from_utf8(bytes).ok().and_then(|text| link_target(&entry.path, text)) else { continue };
        for (path, file) in &out {
            let inside = path.strip_prefix(&target).filter(|rest| rest.is_empty() || rest.starts_with('/'));
            if let Some(rest) = inside {
                total.add(file.1.len() as u64)?;
                copies.push((format!("{}{rest}", entry.path), file.clone()));
            }
        }
    }
    out.extend(copies);
    Ok(out)
}

fn write_tree(files: Vec<(TreeEntry, Vec<u8>)>, target: &Path) -> Result<(), String> {
    for (path, (executable, bytes)) in resolve_links(files)? {
        let file = target.join(&path);
        std::fs::create_dir_all(file.parent().unwrap_or(target)).map_err(|e| e.to_string())?;
        std::fs::write(&file, bytes).map_err(|e| format!("não gravou {path}: {e}"))?;
        if executable {
            set_executable(&file)?;
        }
    }
    Ok(())
}

#[cfg(unix)]
fn set_executable(file: &Path) -> Result<(), String> {
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(file, std::fs::Permissions::from_mode(0o755)).map_err(|e| e.to_string())
}

#[cfg(not(unix))]
fn set_executable(_file: &Path) -> Result<(), String> {
    Ok(())
}

#[derive(Default)]
struct Total {
    files: usize,
    bytes: u64,
}

impl Total {
    fn add(&mut self, bytes: u64) -> Result<(), String> {
        self.files += 1;
        self.bytes += bytes;
        if self.files > MAX_FILES || self.bytes > MAX_BYTES {
            return Err(format!("o plugin passa de {MAX_FILES} arquivos ou {} MB", MAX_BYTES / 1024 / 1024));
        }
        Ok(())
    }
}

struct Copy<'a> {
    root: &'a Path,
    total: Total,
}

impl Copy<'_> {
    /// Links são seguidos só quando resolvem para dentro da pasta de origem.
    fn dir(&mut self, from: &Path, to: &Path, depth: usize) -> Result<(), String> {
        if depth > MAX_DEPTH {
            return Err("pasta funda demais (ou com links em círculo)".into());
        }
        std::fs::create_dir_all(to).map_err(|e| e.to_string())?;
        for entry in std::fs::read_dir(from).map_err(|e| format!("não leu {}: {e}", from.display()))?.flatten() {
            let Ok(real) = dunce::canonicalize(entry.path()) else { continue };
            if entry.file_name() == ".git" || !real.starts_with(self.root) {
                continue;
            }
            let destination = to.join(entry.file_name());
            if real.is_dir() { self.dir(&real, &destination, depth + 1)? } else { self.file(&real, &destination)? }
        }
        Ok(())
    }

    fn file(&mut self, from: &Path, to: &Path) -> Result<(), String> {
        let size = std::fs::metadata(from).map_err(|e| e.to_string())?;
        if !size.is_file() {
            return Ok(());
        }
        self.total.add(size.len())?;
        std::fs::copy(from, to).map(|_| ()).map_err(|e| format!("não copiou {}: {e}", from.display()))
    }
}

pub(super) fn copy_local(from: &Path, to: &Path) -> Result<Origin, String> {
    let root = dunce::canonicalize(from).map_err(|e| format!("não abriu a pasta: {e}"))?;
    if !root.join(super::manifest::MANIFEST_FILE).is_file() {
        return Err("esta pasta não é um Agent Plugin: falta o plugin.json".into());
    }
    Copy { root: &root, total: Total::default() }.dir(&root, to, 0)?;
    Ok(Origin { label: root.to_string_lossy().into_owned(), sha: None })
}

#[cfg(test)]
#[path = "fetch_tests.rs"]
mod tests;
