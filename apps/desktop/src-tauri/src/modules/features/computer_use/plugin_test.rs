//! `mika:plugin-test` for the computer-use tab: opens the same input backend the tools use and reads
//! where the pointer is. Nothing moves and nothing is typed.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, switched_off, TestConnection};

type ReadPointer = fn() -> Result<(i32, i32), String>;

struct ComputerUseTestConnection {
    store: Arc<ConfigStore>,
    read_pointer: ReadPointer,
}

#[async_trait]
impl TestConnection for ComputerUseTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        if self.store.get("computer-use.enabled") != Some(json!(true)) {
            return switched_off("Uso do computador desligado: ligue nesta aba para a Mika usar mouse e teclado.");
        }
        match (self.read_pointer)() {
            Ok((x, y)) => json!({ "ok": true, "message": format!("Mouse e teclado acessíveis (ponteiro em {x}, {y}). Nada foi clicado nem digitado.") }),
            Err(error) => json!({ "ok": false, "message": format!("O sistema não liberou o controle do mouse e teclado: {error}") }),
        }
    }
}

/// Called by `super::settings::register`, the only production caller.
pub(super) fn register(store: Arc<ConfigStore>) {
    registry().register("mika.computer-use", Arc::new(ComputerUseTestConnection { store, read_pointer: super::input_backend::pointer_location }));
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Off, or refused by the OS (macOS without the accessibility permission), is never a pass.
    #[tokio::test]
    async fn passes_only_when_enabled_and_the_system_grants_input() {
        let dir = std::env::temp_dir().join(format!("mika-computer-use-plugin-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = Arc::new(ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap());
        let probe = |read_pointer: ReadPointer| ComputerUseTestConnection { store: Arc::clone(&store), read_pointer };

        store.set("computer-use.enabled", json!(false)).unwrap();
        let off = probe(|| Ok((1, 2))).call(None).await;
        store.set("computer-use.enabled", json!(true)).unwrap();
        let granted = probe(|| Ok((1, 2))).call(None).await;
        let refused = probe(|| Err("sem permissão".into())).call(None).await;
        let _ = std::fs::remove_dir_all(&dir);

        assert_eq!((&off["ok"], &off["off"]), (&json!(false), &json!(true)), "{off}");
        assert_eq!(granted["ok"], json!(true), "{granted}");
        assert_eq!((&refused["ok"], &refused["off"]), (&json!(false), &Value::Null), "a refusal is a real failure: {refused}");
        assert!(refused["message"].as_str().unwrap().contains("sem permissão"));
    }
}
