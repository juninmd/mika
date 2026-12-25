//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/scheduler/index.ts::testConnection`.
//!
//! Nada aqui usa rede: o que impede um lembrete ou uma rotina de disparar é o interruptor da agenda
//! ou o banco local, então o teste confere os dois. Cada aba responde pelo que mostra.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::store::SchedulerStore;
use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

#[derive(Clone, Copy)]
enum Tab {
    Reminders,
    Routines,
}

struct SchedulerTestConnection {
    store: Arc<SchedulerStore>,
    config: Arc<ConfigStore>,
    tab: Tab,
}

impl SchedulerTestConnection {
    fn read(&self) -> Result<String, String> {
        match self.tab {
            Tab::Reminders => self.store.list().map(|reminders| format!("Banco local de lembretes lido: {} agendado(s).", reminders.len())),
            Tab::Routines => self.store.list_routines().map(|routines| {
                let active = routines.iter().filter(|routine| routine.enabled).count();
                format!("Banco local de rotinas lido: {} rotina(s), {active} ligada(s).", routines.len())
            }),
        }
    }
}

#[async_trait]
impl TestConnection for SchedulerTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        if self.config.get("scheduler.enabled") == Some(json!(false)) {
            return json!({ "ok": false, "off": true, "message": "Agenda desligada: nenhum lembrete ou rotina dispara. Ligue nesta aba." });
        }
        match self.read() {
            Ok(message) => json!({ "ok": true, "message": message }),
            Err(error) => json!({ "ok": false, "message": format!("O banco da agenda não respondeu: {error}") }),
        }
    }
}

/// Chamado por `super::tool::register`, único chamador de produção.
pub(super) fn register(store: Arc<SchedulerStore>, config: Arc<ConfigStore>) {
    let handler = |tab| Arc::new(SchedulerTestConnection { store: Arc::clone(&store), config: Arc::clone(&config), tab });
    registry().register("mika.scheduler", handler(Tab::Reminders));
    registry().register("mika.scheduler/routines", handler(Tab::Routines));
}

#[cfg(test)]
mod tests {
    use super::*;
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

    /// Regression: Rotinas shares the plugin id with Lembretes and its button counted reminders.
    #[tokio::test]
    async fn each_tab_reads_its_own_table_and_a_switched_off_agenda_never_passes() {
        let dir = TempDir::new();
        let config = Arc::new(ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap());
        let agenda = Arc::new(SchedulerStore::open(&dir.0.join("scheduler.db")).unwrap());
        agenda.add("r1".into(), "tomar água".into(), 1, "none", 0, None).unwrap();
        register(agenda, Arc::clone(&config));

        let ctx = InvokeContext { window_type: WindowType::Main, window_label: "test".into(), plugin_id: None };
        let test = async |tab: &str| {
            crate::modules::settings::plugin_test::dispatch(&config, &ctx, &dir.0, &json!({ "pluginId": "mika.scheduler", "tabId": tab })).await.unwrap()
        };
        assert!(test("scheduler").await["message"].as_str().unwrap().contains("1 agendado(s)"));
        let routines = test("routines").await;
        assert!(routines["message"].as_str().unwrap().contains("0 rotina(s)"), "{routines}");

        config.set("scheduler.enabled", json!(false)).unwrap();
        for tab in ["scheduler", "routines"] {
            assert_eq!(test(tab).await["ok"], json!(false), "{tab}");
        }
    }
}
