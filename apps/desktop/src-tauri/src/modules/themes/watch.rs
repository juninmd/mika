//! Varredura da pasta de temas a cada 2 s: quando a assinatura (nome, tamanho, mtime) dos arquivos
//! muda, avisa as janelas com [`CHANGED_EVENT`]. Polling e não um watcher do SO: os três sistemas
//! se comportam igual, e a pasta tem no máximo [`super::MAX_THEMES`] arquivos.

use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use serde_json::json;
use tauri::{AppHandle, Emitter, Manager};

use crate::protocol::WindowType;

/// Espelhado em `DESKTOP_EVENT_CHANNELS.UserThemesChanged`.
pub const CHANGED_EVENT: &str = "mika:event:user-themes-changed";
const TICK: Duration = Duration::from_secs(2);

pub(super) fn signature(dir: &Path) -> Vec<(String, u64, Option<SystemTime>)> {
    let Ok(read) = std::fs::read_dir(dir) else { return Vec::new() };
    let mut entries: Vec<_> = read
        .filter_map(Result::ok)
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            Some((e.file_name().to_string_lossy().into_owned(), meta.len(), meta.modified().ok()))
        })
        .collect();
    entries.sort();
    entries
}

pub fn notify<R: tauri::Runtime>(app: &AppHandle<R>) {
    for label in app.webview_windows().keys().cloned().collect::<Vec<_>>() {
        if WindowType::from_label(&label) == WindowType::PluginView {
            continue;
        }
        let _ = app.emit_to(label.as_str(), CHANGED_EVENT, json!({}));
    }
}

pub(super) fn spawn(app: AppHandle, dir: PathBuf) {
    tauri::async_runtime::spawn(async move {
        let mut last = signature(&dir);
        let mut interval = tokio::time::interval(TICK);
        let mut shutdown_rx = crate::shutdown::subscribe();
        loop {
            tokio::select! {
                _ = crate::shutdown::until_triggered(&mut shutdown_rx) => break,
                _ = interval.tick() => {}
            }
            let now = signature(&dir);
            if now != last {
                last = now;
                notify(&app);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rewriting_a_theme_file_changes_the_signature() {
        let dir = std::env::temp_dir().join(format!("mika-themes-sig-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let before = signature(&dir);
        std::fs::write(dir.join("a.json"), "{}").unwrap();
        let after = signature(&dir);
        std::fs::write(dir.join("a.json"), "{\"name\":1}").unwrap();
        let rewritten = signature(&dir);
        let _ = std::fs::remove_dir_all(&dir);
        assert_ne!(before, after);
        assert_ne!(after, rewritten);
    }

    #[test]
    fn changed_event_is_declared_in_the_typescript_contract() {
        let contract = include_str!("../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        assert!(contract.contains(&format!("UserThemesChanged: '{CHANGED_EVENT}'")));
    }
}
