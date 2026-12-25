//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/mood/index.ts::testConnection`.
//!
//! Tudo é local: o teste lê o humor em memória e a afinidade salva, os mesmos valores do prompt.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::persistence::PersistentAffinity;
use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

struct MoodTestConnection {
    affinity: PersistentAffinity,
}

#[async_trait]
impl TestConnection for MoodTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        let affinity = self.affinity.snapshot();
        let score = affinity["score"].as_f64().unwrap_or(0.0).round();
        json!({ "ok": true, "message": format!("Humor agora: {}. Afinidade: {score}%.", super::current_mood_label()) })
    }
}

/// Chamado por `super::persistence::register`, único chamador de produção.
pub(super) fn register(store: Arc<ConfigStore>) {
    registry().register("mika.mood", Arc::new(MoodTestConnection { affinity: PersistentAffinity::new(store) }));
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
            let path = std::env::temp_dir().join(format!("mika-mood-plugin-test-{}-{unique}", std::process::id()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TempDir {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    /// Calls the handler itself: other tests register the module with their own store in the shared registry.
    #[tokio::test]
    async fn reports_the_saved_affinity() {
        let dir = TempDir::new();
        let store = Arc::new(ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap());
        store.set("character.affinityScore", json!(50.0)).unwrap();
        let result = MoodTestConnection { affinity: PersistentAffinity::new(store) }.call(None).await;
        assert_eq!(result["ok"], json!(true));
        assert!(result["message"].as_str().unwrap().contains("Afinidade: 75%"), "{result}");
    }
}
