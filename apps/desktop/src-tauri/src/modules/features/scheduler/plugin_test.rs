//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/scheduler/index.ts::testConnection`.
//!
//! Lembretes não usam rede: o que pode falhar é o banco local, então o teste o lê.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::store::SchedulerStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

struct SchedulerTestConnection {
    store: Arc<SchedulerStore>,
}

#[async_trait]
impl TestConnection for SchedulerTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        match self.store.list() {
            Ok(reminders) => json!({ "ok": true, "message": format!("Banco local de lembretes lido: {} agendado(s).", reminders.len()) }),
            Err(error) => json!({ "ok": false, "message": format!("O banco de lembretes não respondeu: {error}") }),
        }
    }
}

/// Chamado por `super::tool::register`, único chamador de produção.
pub(super) fn register(store: Arc<SchedulerStore>) {
    registry().register("mika.scheduler", Arc::new(SchedulerTestConnection { store }));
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
            let path = std::env::temp_dir().join(format!("mika-scheduler-plugin-test-{}-{unique}", std::process::id()));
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
    async fn dispatch_reads_the_reminders_it_reports() {
        let dir = TempDir::new();
        let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
        let reminders = Arc::new(SchedulerStore::open(&dir.0.join("scheduler.db")).unwrap());
        reminders.add("r1".into(), "tomar água".into(), 1, "none", 0, None).unwrap();
        register(reminders);

        let ctx = InvokeContext { window_type: WindowType::Main, window_label: "test".into(), plugin_id: None };
        let result = crate::modules::settings::plugin_test::dispatch(&store, &ctx, &dir.0, &json!({ "pluginId": "mika.scheduler" }))
            .await
            .unwrap();
        assert_eq!(result["ok"], json!(true));
        assert!(result["message"].as_str().unwrap().contains("1 agendado(s)"));
    }
}
