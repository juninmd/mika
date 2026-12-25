//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/user/index.ts::testConnection`.
//!
//! Tudo é local: o teste lê o perfil salvo e diz quantos campos a Mika conhece.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::tool::USER_PROFILE_KEYS;
use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

struct UserTestConnection {
    store: Arc<ConfigStore>,
}

#[async_trait]
impl TestConnection for UserTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        let schema_defaults = self.store.schema().defaults();
        let filled = USER_PROFILE_KEYS.iter().filter(|key| self.store.get(&format!("user.{key}")).as_ref() != schema_defaults["user"].get(**key)).count();
        json!({ "ok": true, "message": format!("Perfil lido: {filled} de {} campos preenchidos.", USER_PROFILE_KEYS.len()) })
    }
}

/// Chamado por `super::tool::register`, único chamador de produção.
pub(super) fn register(store: Arc<ConfigStore>) {
    registry().register("mika.user", Arc::new(UserTestConnection { store }));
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
            let path = std::env::temp_dir().join(format!("mika-user-plugin-test-{}-{unique}", std::process::id()));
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
    async fn counts_the_fields_the_user_filled() {
        let dir = TempDir::new();
        let store = Arc::new(ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap());
        store.set("user.name", json!("Ana")).unwrap();
        let result = UserTestConnection { store }.call(None).await;
        assert_eq!(result["ok"], json!(true));
        assert!(result["message"].as_str().unwrap().contains("Perfil lido: 1 de"), "{result}");
    }
}
