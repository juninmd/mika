//! Temas do usuário: um arquivo `<app_data>/themes/<id>.json` por tema, com a mesma paleta de 12
//! cores dos temas embutidos (`apps/desktop/src/renderer/src/theme-palette.ts`).
//!
//! Outro programa (um script de tema do sistema, por exemplo) pode escrever o arquivo; a varredura
//! de [`watch`] percebe a mudança e avisa as janelas sem reiniciar. Arquivo inválido aparece na
//! lista com o motivo, em vez de sumir — mesmo princípio das skills.

mod channels;
mod parse;
mod watch;

use std::path::{Path, PathBuf};

pub use channels::modules;
pub use parse::UserTheme;

/// Teto de arquivos lidos: uma pasta com milhares de JSON não pode travar a tela de temas.
pub const MAX_THEMES: usize = 50;

pub fn dir(app_data: &Path) -> PathBuf {
    app_data.join("themes")
}

/// Todos os `.json` da pasta, em ordem de nome. Link simbólico é ignorado.
pub fn scan(root: &Path) -> Vec<UserTheme> {
    let Ok(read) = std::fs::read_dir(root) else { return Vec::new() };
    let mut files: Vec<(String, PathBuf)> = read
        .filter_map(Result::ok)
        .filter(|e| e.file_type().map(|t| t.is_file()).unwrap_or(false))
        .filter_map(|e| {
            let name = e.file_name().into_string().ok()?;
            let id = name.strip_suffix(".json")?.to_string();
            Some((id, e.path()))
        })
        .collect();
    files.sort();
    files.into_iter().take(MAX_THEMES).map(|(id, path)| parse::read(&id, &path)).collect()
}

/// Liga a varredura da pasta; ver [`watch`].
pub fn arm(app: &tauri::AppHandle) {
    match crate::state::app_data_dir(app) {
        Ok(app_data) => watch::spawn(app.clone(), dir(&app_data)),
        Err(error) => log::warn!("temas: não resolveu app_data_dir: {error}"),
    }
}
