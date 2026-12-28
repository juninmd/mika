//! Pasta de projeto que o usuário escreveu na conversa ("o repo fica em D:\Solutions\mika"). Quem
//! confirma é o disco: só entra um caminho que existe e está dentro de um repositório git.

use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use regex::Regex;

const MAX_PATHS: usize = 10;
const MAX_CUTS: usize = 12;

/// Início de um caminho absoluto. `\\servidor` e `//servidor` ficam de fora: só olhar um deles já abriria
/// uma conexão de rede.
fn path_start() -> &'static Regex {
    static PATTERN: OnceLock<Regex> = OnceLock::new();
    PATTERN.get_or_init(|| Regex::new(r#"(?:^|[\s"'`(\[])([A-Za-z]:[\\/][^\\/]|~[\\/]|/[^\s/\\])"#).expect("static path pattern"))
}

fn expand_home(raw: &str) -> Option<PathBuf> {
    match raw.strip_prefix("~/").or_else(|| raw.strip_prefix("~\\")) {
        Some(rest) => std::env::home_dir().map(|home| home.join(rest)),
        None => Some(PathBuf::from(raw)),
    }
}

fn repository_of(path: &Path) -> Option<PathBuf> {
    let real = dunce::canonicalize(path).ok()?;
    real.ancestors().find(|folder| folder.join(".git").exists()).map(Path::to_path_buf)
}

/// Pasta pode ter espaço no nome: tenta o resto da linha e vai cortando a última palavra.
fn repository_at(rest: &str) -> Option<PathBuf> {
    let mut raw = rest.split(['\n', '\r', '"', '\'', '`', '<', '>', '|', '*', '?']).next()?;
    for _ in 0..MAX_CUTS {
        raw = raw.trim_end_matches(|c: char| c.is_whitespace() || ".,;:!)]".contains(c));
        let path = expand_home(raw).filter(|path| path.is_absolute());
        if let Some(repository) = path.and_then(|path| repository_of(&path)) {
            return Some(repository);
        }
        raw = &raw[..raw.rfind(char::is_whitespace)?];
    }
    None
}

pub(super) fn repositories_in(text: &str) -> Vec<PathBuf> {
    let mut found: Vec<PathBuf> = Vec::new();
    for start in path_start().captures_iter(text).take(MAX_PATHS).filter_map(|captures| captures.get(1)) {
        if let Some(repository) = repository_at(&text[start.start()..]).filter(|repository| !found.contains(repository)) {
            found.push(repository);
        }
    }
    found
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_repository_that_exists_counts_and_a_file_leads_to_its_root() {
        let root = std::env::temp_dir().join(format!("mika-project-ingest-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let root = dunce::canonicalize(root).unwrap();
        let (shop, site) = (root.join("Loja Virtual"), root.join("site"));
        for repository in [&shop, &site] {
            std::fs::create_dir_all(repository.join(".git")).unwrap();
        }
        std::fs::create_dir_all(root.join("Downloads")).unwrap();
        std::fs::write(shop.join("main.rs"), "").unwrap();

        let (shop_text, site_text) = (shop.display(), site.display());
        assert_eq!(repositories_in(&format!("a loja fica em {shop_text}, arruma o login")), vec![shop.clone()]);
        assert_eq!(repositories_in(&format!("compara {site_text} com \"{shop_text}/main.rs\"")), vec![site.clone(), shop.clone()]);
        assert!(repositories_in(&format!("abre {}/Downloads e {}/nao-existe", root.display(), root.display())).is_empty());
        assert!(repositories_in("veja https://github.com/a/b ou /ajuda ou //servidor/pasta").is_empty());
        let _ = std::fs::remove_dir_all(root);
    }
}
