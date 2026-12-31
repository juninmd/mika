//! `mika:plugin-test` for the Crônicas tab: says whether the chapter file opened and how many chapters it holds.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

use super::feature::master_enabled;
use super::store::ChronicleStore;

struct ChroniclesTestConnection {
    store: &'static ChronicleStore,
    config: Arc<ConfigStore>,
}

#[async_trait]
impl TestConnection for ChroniclesTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        if !self.store.readable() {
            return json!({
                "ok": false,
                "message": "O arquivo das crônicas não abriu; nada novo será gravado por cima. Reinicie a Mika; se continuar, restaure um backup.",
            });
        }
        let count = self.store.list().len();
        if master_enabled(&self.config) {
            json!({ "ok": true, "message": format!("Crônicas locais prontas: {count} capítulo(s) guardado(s).") })
        } else {
            json!({ "ok": true, "message": format!("Crônicas desligadas nas configurações ({count} capítulo(s) guardado(s)).") })
        }
    }
}

/// Called by `super::register`, the only production caller.
pub(super) fn register(store: &'static ChronicleStore, config: Arc<ConfigStore>) {
    registry().register("mika.chronicles", Arc::new(ChroniclesTestConnection { store, config }));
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
            let path = std::env::temp_dir().join(format!("mika-chronicles-plugin-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[tokio::test]
    async fn the_test_button_tells_an_opened_store_from_a_broken_one() {
        let dir = TempDir::new();
        let config = Arc::new(ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap());
        let ok_store: &'static ChronicleStore = Box::leak(Box::new(ChronicleStore::open(&dir.0.join("chronicles.json")).unwrap()));
        let handler = ChroniclesTestConnection { store: ok_store, config: Arc::clone(&config) };
        let ok = handler.call(None).await;
        assert_eq!(ok["ok"], json!(true));
        assert!(ok["message"].as_str().unwrap().contains("0 capítulo(s)"), "{ok}");

        let broken = dir.0.join("broken.json");
        std::fs::write(&broken, "{ not json").unwrap();
        let broken_store: &'static ChronicleStore = Box::leak(Box::new(ChronicleStore::open(&broken).unwrap()));
        let handler = ChroniclesTestConnection { store: broken_store, config };
        let fail = handler.call(None).await;
        assert_eq!(fail["ok"], json!(false), "{fail}");
        assert!(fail["message"].as_str().unwrap().contains("não abriu"), "{fail}");
    }
}
