//! Onde procurar os CLIs de agentes. App aberto pelo menu/dock (macOS, Linux) não herda o PATH do
//! shell, então `claude` instalado em `~/.local/bin` ou `npx` do nvm "não existem" para ele. A busca
//! usa o PATH e, depois dele, as pastas onde esses instaladores gravam. O filho recebe a mesma lista
//! como PATH, senão o `npx` achado aqui não acha o próprio `node`.

use std::ffi::{OsStr, OsString};
use std::path::{Path, PathBuf};

const HOME_DIRS: &[&str] = &[
    ".local/bin", ".claude/local", ".npm-global/bin", ".bun/bin", ".volta/bin", ".opencode/bin", ".cargo/bin",
    ".grok/bin", "AppData/Roaming/npm", "AppData/Local/agy/bin", "scoop/shims",
];
#[cfg(not(windows))]
const SYSTEM_DIRS: &[&str] = &["/opt/homebrew/bin", "/usr/local/bin", "/home/linuxbrew/.linuxbrew/bin"];
#[cfg(windows)]
const SYSTEM_DIRS: &[&str] = &["C:\\Program Files\\nodejs"];

/// `v26.15.0` → (26, 15, 0); nome fora do formato vai para o fim da fila.
fn version_key(path: &Path) -> (u32, u32, u32) {
    let name = path.file_name().and_then(OsStr::to_str).unwrap_or_default();
    let mut parts = name.trim_start_matches('v').split('.').map(|part| part.parse().unwrap_or(0));
    let mut next = || parts.next().unwrap_or(0);
    (next(), next(), next())
}

/// `bin` do Node mais novo instalado pelo nvm: ele não cria um caminho estável fora do shell.
fn nvm_bin(home: &Path) -> Option<PathBuf> {
    let versions = std::fs::read_dir(home.join(".nvm/versions/node")).ok()?;
    versions.flatten().map(|entry| entry.path()).max_by_key(|path| version_key(path)).map(|path| path.join("bin"))
}

pub(crate) fn search_dirs(path: Option<&OsStr>, home: Option<&Path>) -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = path.map(|raw| std::env::split_paths(raw).collect()).unwrap_or_default();
    let mut extra: Vec<PathBuf> = SYSTEM_DIRS.iter().map(PathBuf::from).collect();
    if let Some(home) = home {
        extra.extend(HOME_DIRS.iter().map(|dir| home.join(dir)));
        extra.extend(nvm_bin(home));
    }
    for dir in extra {
        if !dirs.contains(&dir) && dir.is_dir() {
            dirs.push(dir);
        }
    }
    dirs
}

/// PATH efetivo da busca e do processo filho.
pub(crate) fn search_path() -> OsString {
    let path = std::env::var_os("PATH");
    let home = std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from);
    std::env::join_paths(search_dirs(path.as_deref(), home.as_deref())).unwrap_or_else(|_| path.unwrap_or_default())
}

/// Resolve um comando (inclusive shims `.cmd`/`.bat` no Windows) para o executável.
pub(crate) fn find_command(command: &str, path: &OsStr) -> Result<PathBuf, String> {
    let cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("."));
    which::which_in(command, Some(path), cwd).map_err(|error| format!("comando '{command}' não encontrado no PATH: {error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// O caso do app aberto pelo dock: PATH mínimo, CLI em `~/.local/bin`, Node só no nvm.
    #[test]
    fn installer_folders_missing_from_path_are_searched_after_it() {
        let home = std::env::temp_dir().join(format!("mika-locate-{}", uuid::Uuid::new_v4()));
        for dir in [".local/bin", ".nvm/versions/node/v9.11.2/bin", ".nvm/versions/node/v26.15.0/bin"] {
            std::fs::create_dir_all(home.join(dir)).unwrap();
        }
        let dirs = search_dirs(Some(OsStr::new("/usr/bin")), Some(&home));
        let _ = std::fs::remove_dir_all(&home);
        assert_eq!(dirs[0], PathBuf::from("/usr/bin"), "o PATH do usuário vence");
        assert!(dirs.contains(&home.join(".local/bin")));
        assert!(dirs.contains(&home.join(".nvm/versions/node/v26.15.0/bin")), "{dirs:?}");
        assert!(!dirs.contains(&home.join(".nvm/versions/node/v9.11.2/bin")), "só o Node mais novo");
        assert!(!dirs.contains(&home.join(".bun/bin")), "pasta inexistente fica fora");
    }
}
