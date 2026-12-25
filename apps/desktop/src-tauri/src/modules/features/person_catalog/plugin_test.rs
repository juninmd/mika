//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/person-catalog/index.ts::testConnection`.
//!
//! Tudo é local: o teste diz se `catalog.json` foi lido e quantas pessoas tem.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::store::CatalogStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

struct PersonCatalogTestConnection {
    store: &'static CatalogStore,
}

#[async_trait]
impl TestConnection for PersonCatalogTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        match self.store.health() {
            Ok(people) => json!({ "ok": true, "message": format!("Catálogo local lido: {people} pessoa(s).") }),
            Err(error) => json!({ "ok": false, "message": format!("Problema no catálogo de pessoas: {error}.") }),
        }
    }
}

/// Chamado por `super::tool::register_tools`, único chamador de produção.
pub(super) fn register(store: &'static CatalogStore) {
    registry().register("mika.person-catalog", Arc::new(PersonCatalogTestConnection { store }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::store::ConfigStore;
    use crate::protocol::{InvokeContext, WindowType};
    use std::path::PathBuf;

    struct TempDir(PathBuf);
    impl TempDir {
        fn new() -> Self {
            use std::sync::atomic::{AtomicU32, Ordering};
            static COUNTER: AtomicU32 = AtomicU32::new(0);
            let unique = COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = std::env::temp_dir().join(format!("mika-person-catalog-plugin-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// A file that exists but cannot be read shows an empty Pessoas screen; the button used to answer
    /// "montado" anyway.
    #[tokio::test]
    async fn dispatch_tells_an_empty_catalog_from_an_unreadable_one() {
        let dir = TempDir::new();
        let config = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
        let ctx = InvokeContext { window_type: WindowType::Main, window_label: "test".into(), plugin_id: None };
        let payload = json!({ "pluginId": "mika.person-catalog" });

        register(Box::leak(Box::new(CatalogStore::open(&dir.0.join("catalog.json")).unwrap())));
        let empty = crate::modules::settings::plugin_test::dispatch(&config, &ctx, &dir.0, &payload).await.unwrap();
        assert_eq!(empty["ok"], json!(true));
        assert!(empty["message"].as_str().unwrap().contains("0 pessoa(s)"), "{empty}");

        std::fs::write(dir.0.join("broken.json"), "{ not json").unwrap();
        register(Box::leak(Box::new(CatalogStore::open(&dir.0.join("broken.json")).unwrap())));
        let broken = crate::modules::settings::plugin_test::dispatch(&config, &ctx, &dir.0, &payload).await.unwrap();
        assert_eq!(broken["ok"], json!(false), "{broken}");
        assert!(broken["message"].as_str().unwrap().contains(".bak"), "names the preserved original: {broken}");

        std::fs::create_dir_all(dir.0.join("unreadable.json")).unwrap();
        register(Box::leak(Box::new(CatalogStore::open(&dir.0.join("unreadable.json")).unwrap())));
        let unreadable = crate::modules::settings::plugin_test::dispatch(&config, &ctx, &dir.0, &payload).await.unwrap();
        assert_eq!(unreadable["ok"], json!(false), "{unreadable}");
    }
}
