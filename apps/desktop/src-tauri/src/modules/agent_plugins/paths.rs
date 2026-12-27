//! Caminhos do pacote: tudo que o plugin fornece tem de resolver, com links já seguidos, para dentro da
//! raiz dele. Também é aqui que `${PLUGIN_ROOT}` e `${PLUGIN_DATA}` viram caminho.

use std::path::{Component, Path, PathBuf};

const ROOT_VAR: &str = "${PLUGIN_ROOT}";
const DATA_VAR: &str = "${PLUGIN_DATA}";

/// Raiz do pacote e pasta de dados, ambas absolutas e já resolvidas.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Roots {
    pub root: PathBuf,
    pub data: PathBuf,
}

impl Roots {
    /// Cria a pasta de dados (a spec exige que ela exista antes de qualquer processo do plugin).
    pub fn prepare(root: &Path, data: &Path) -> Result<Self, String> {
        std::fs::create_dir_all(data).map_err(|e| format!("não criou a pasta de dados do plugin: {e}"))?;
        // `dunce`: o prefixo `\\?\` do Windows quebra `cmd.exe` e vários interpretadores.
        let resolve = |path: &Path| dunce::canonicalize(path).map_err(|e| format!("não resolveu {}: {e}", path.display()));
        Ok(Self { root: resolve(root)?, data: resolve(data)? })
    }

    /// Uma passada só, sem reexaminar o texto que entrou; qualquer outro `${...}` fica literal.
    pub fn expand(&self, text: &str) -> String {
        let mut out = String::with_capacity(text.len());
        let mut rest = text;
        while let Some(at) = rest.find("${PLUGIN_") {
            out.push_str(&rest[..at]);
            rest = &rest[at..];
            let (value, len) = if rest.starts_with(ROOT_VAR) {
                (self.root.to_string_lossy(), ROOT_VAR.len())
            } else if rest.starts_with(DATA_VAR) {
                (self.data.to_string_lossy(), DATA_VAR.len())
            } else {
                ("${".into(), 2)
            };
            out.push_str(&value);
            rest = &rest[len..];
        }
        out + rest
    }
}

/// `relative` (`a/b`, sem `./`) resolvido dentro de `root`. `Ok(None)` = não existe.
pub fn inside(root: &Path, relative: &str) -> Result<Option<PathBuf>, String> {
    match dunce::canonicalize(root.join(relative)) {
        Ok(path) if path.starts_with(root) => Ok(Some(path)),
        Ok(_) => Err(format!("{relative} aponta para fora do plugin")),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(error) => Err(format!("não leu {relative}: {error}")),
    }
}

/// Extensões que o Windows executa: `./hooks/check` acha o `check.cmd` que o pacote trouxe.
const EXECUTABLE_SUFFIXES: &[&str] = if cfg!(windows) { &["", ".exe", ".cmd", ".bat"] } else { &[""] };

fn packaged_command(roots: &Roots, relative: &str) -> Result<String, String> {
    for suffix in EXECUTABLE_SUFFIXES {
        if let Some(path) = inside(&roots.root, &format!("{relative}{suffix}"))?.filter(|path| path.is_file()) {
            return Ok(path.to_string_lossy().into_owned());
        }
    }
    Err(format!("o comando ./{relative} não existe no pacote"))
}

/// `command`: nome puro (achado no PATH na hora de rodar) ou `./…` do pacote, sem expandir placeholder.
pub fn command(token: &str, roots: &Roots) -> Result<String, String> {
    if let Some(relative) = token.strip_prefix("./") {
        return packaged_command(roots, relative);
    }
    let bare = !token.is_empty() && token != "." && token != ".." && !token.contains(['/', '\\', ':', '\0']) && !token.contains(char::is_whitespace);
    if bare { Ok(token.to_string()) } else { Err(format!("command '{token}' tem de ser um executável só, ou um caminho ./ do pacote")) }
}

fn has_parent(path: &str) -> bool {
    Path::new(path).components().any(|part| !matches!(part, Component::Normal(_) | Component::CurDir))
}

fn cwd_in_data(rest: &str, roots: &Roots) -> Result<PathBuf, String> {
    if has_parent(rest) {
        return Err("cwd sai da pasta de dados do plugin".into());
    }
    let dir = roots.data.join(rest);
    std::fs::create_dir_all(&dir).map_err(|e| format!("não criou o cwd: {e}"))?;
    let resolved = dunce::canonicalize(&dir).map_err(|e| e.to_string())?;
    resolved.starts_with(&roots.data).then_some(resolved).ok_or_else(|| "cwd sai da pasta de dados do plugin".into())
}

/// `cwd` de um servidor stdio: ausente = raiz do pacote; só as três formas da spec.
pub fn cwd(value: Option<&str>, roots: &Roots) -> Result<PathBuf, String> {
    let Some(value) = value else { return Ok(roots.root.clone()) };
    let under = |var: &str| match value.strip_prefix(var) {
        Some("") => Some(""),
        Some(rest) => rest.strip_prefix('/'),
        None => None,
    };
    if let Some(rest) = under(DATA_VAR) {
        return cwd_in_data(&roots.expand(rest), roots);
    }
    let relative = under(ROOT_VAR).or_else(|| value.strip_prefix("./")).ok_or("cwd tem de começar com ./, ${PLUGIN_ROOT} ou ${PLUGIN_DATA}")?;
    inside(&roots.root, &roots.expand(relative))?.filter(|path| path.is_dir()).ok_or_else(|| format!("cwd {value} não é uma pasta do pacote"))
}

#[cfg(test)]
#[path = "paths_tests.rs"]
mod tests;
