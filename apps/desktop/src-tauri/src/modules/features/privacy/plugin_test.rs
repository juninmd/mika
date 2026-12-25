//! `mika:plugin-test` for the Privacidade tab. The three tools behind the tab only register once
//! every store they reach has opened (`super::register`), so a missing tool is a button that fails.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

const TOOLS: [(&str, &str); 3] =
    [("clear_history", "apagar tudo"), ("export_data", "exportar seus dados"), ("list_memories", "listar o que a Mika lembra")];

fn gates_summary(config: &ConfigStore) -> String {
    let offline = config.get("privacy.offlineMode").and_then(|v| v.as_bool()).unwrap_or(false);
    let screen_capture = config.get("privacy.screenCapture").and_then(|v| v.as_bool()).unwrap_or(false);
    let clipboard = config.get("privacy.clipboardLogging").and_then(|v| v.as_bool()).unwrap_or(false);
    format!(
        "{}, {}, {}",
        if offline { "rede bloqueada" } else { "rede liberada" },
        if screen_capture { "captura de tela ligada" } else { "captura de tela desligada" },
        if clipboard { "área de transferência no contexto" } else { "área de transferência protegida" },
    )
}

fn verdict(config: &ConfigStore, is_ready: impl Fn(&str) -> bool) -> Value {
    let missing: Vec<&str> = TOOLS.iter().filter(|(tool, _)| !is_ready(tool)).map(|(_, label)| *label).collect();
    if missing.is_empty() {
        return json!({
            "ok": true,
            "message": format!("Apagar tudo, exportar e listar memórias prontos. Estado atual: {}.", gates_summary(config)),
        });
    }
    json!({
        "ok": false,
        "message": format!(
            "Não abri os dados locais, então isto não funciona agora: {}. Reinicie a Mika; se continuar, veja os logs.",
            missing.join(", "),
        ),
    })
}

struct PrivacyTestConnection {
    config: Arc<ConfigStore>,
}

#[async_trait]
impl TestConnection for PrivacyTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        verdict(&self.config, |tool| crate::modules::tools::registry().get(tool).is_some())
    }
}

/// Chamado por `super::register`, único chamador de produção.
pub(super) fn register(config: Arc<ConfigStore>) {
    registry().register("mika.privacy", Arc::new(PrivacyTestConnection { config }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            use std::sync::atomic::{AtomicU32, Ordering};
            static COUNTER: AtomicU32 = AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-privacy-plugin-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    fn config(dir: &TempDir) -> ConfigStore {
        ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap()
    }

    #[test]
    fn a_button_whose_store_did_not_open_is_named() {
        let dir = TempDir::new();
        let result = verdict(&config(&dir), |tool| tool != "clear_history");
        assert_eq!(result["ok"], json!(false));
        let message = result["message"].as_str().unwrap();
        assert!(message.contains("apagar tudo") && !message.contains("exportar"), "{message}");
    }

    #[test]
    fn a_working_tab_reports_the_gates_as_they_are_now() {
        let dir = TempDir::new();
        let store = config(&dir);
        store.set("privacy.offlineMode", json!(true)).unwrap();
        let result = verdict(&store, |_| true);
        assert_eq!(result["ok"], json!(true));
        assert!(result["message"].as_str().unwrap().contains("rede bloqueada"));
    }
}
