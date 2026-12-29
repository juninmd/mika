//! `mika:plugin-test` for the browser tab: a real search on the configured engine, the same call the
//! `web` tool makes.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::{search, web_enabled, BrowserError, SearchError};
use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, switched_off, TestConnection};

const PROBE_QUERY: &str = "wikipedia";

fn reason(error: SearchError) -> String {
    match error {
        SearchError::Fetch(BrowserError::Ssrf(message) | BrowserError::Offline(message)) => message,
        SearchError::Fetch(BrowserError::BadStatus(status)) => format!("O buscador respondeu HTTP {status}."),
        SearchError::Fetch(BrowserError::TooManyRedirects) => "O buscador redirecionou vezes demais.".into(),
        SearchError::Fetch(BrowserError::Network(_)) => "Não consegui chegar ao buscador (DNS, rede ou timeout).".into(),
        SearchError::BlockedByEngine { engine } => format!("O buscador ({engine}) pediu verificação anti-robô. Escolha outro nesta aba."),
        SearchError::OffTopic => "O buscador respondeu com páginas de outro assunto. Escolha outro nesta aba.".into(),
        SearchError::AllEnginesFailed => "Nenhum buscador respondeu com resultados.".into(),
    }
}

async fn run(store: &ConfigStore) -> Result<String, String> {
    let engine = super::chosen_engine(store);
    let results = search(store, PROBE_QUERY, &engine).await.map_err(reason)?;
    if results.is_empty() {
        return Err(format!("O buscador ({engine}) respondeu sem nenhum resultado."));
    }
    Ok(format!("Pesquisa real feita pelo buscador ({engine}): {} resultado(s).", results.len()))
}

struct BrowserTestConnection {
    store: Arc<ConfigStore>,
}

#[async_trait]
impl TestConnection for BrowserTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        if !web_enabled(&self.store) {
            return switched_off("Navegação desligada: ligue nesta aba para a Mika pesquisar.");
        }
        let result = run(&self.store).await;
        json!({ "ok": result.is_ok(), "message": result.unwrap_or_else(|error| error) })
    }
}

/// Called by `modules::register_config_bound_tools`: the settings tab registers without a store.
pub fn register(store: Arc<ConfigStore>) {
    registry().register("mika.browser", Arc::new(BrowserTestConnection { store }));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// NEGATIVE, both without touching the network: the button names the switch that is off.
    #[tokio::test]
    async fn names_the_setting_that_blocks_the_search() {
        let dir = std::env::temp_dir().join(format!("mika-browser-plugin-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = Arc::new(ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap());

        store.set("browser.enabled", json!(false)).unwrap();
        let off = BrowserTestConnection { store: Arc::clone(&store) }.call(None).await;
        assert_eq!((&off["ok"], &off["off"]), (&json!(false), &json!(true)), "{off}");

        store.set("browser.enabled", json!(true)).unwrap();
        store.set("privacy.offlineMode", json!(true)).unwrap();
        store.set("browser.searchEngine", json!("bing")).unwrap();
        let offline = run(&store).await.unwrap_err();
        let _ = std::fs::remove_dir_all(&dir);
        assert!(offline.contains("privacy.offlineMode"), "{offline}");
    }
}
