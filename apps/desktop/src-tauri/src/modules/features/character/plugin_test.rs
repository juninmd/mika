//! `mika:plugin-test` (ramo genérico, `modules/settings/plugin_test.rs`) — porte de
//! `apps/desktop/src/features/character/index.ts::testConnection`.
//!
//! O que a aba muda é o prompt: o teste monta o mesmo system prompt de um turno e confere se a
//! personagem salva está nele. Antes respondia um "ok" fixo.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::settings::plugin_test::{registry, TestConnection};

struct CharacterTestConnection {
    store: Arc<ConfigStore>,
}

async fn run(store: &ConfigStore) -> Result<String, String> {
    let name = store.get("character.name").and_then(|v| v.as_str().map(|s| s.trim().to_string())).unwrap_or_default();
    if name.is_empty() {
        return Err("A personagem está sem nome. Preencha o nome nesta aba.".into());
    }
    let prompt = crate::modules::brain::persona::compose_system_prompt(store, "", &[]).await.map_err(|error| format!("O prompt da personagem não foi montado: {error}"))?;
    if !prompt.system.contains(&name) && !prompt.context.contains(&name) {
        return Err(format!("O nome {name} não chegou ao prompt."));
    }
    let size = prompt.system.chars().count() + prompt.context.chars().count();
    Ok(format!("{name} está pronta para conversar: personalidade e regras montadas ({size} caracteres)."))
}

#[async_trait]
impl TestConnection for CharacterTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        let result = run(&self.store).await;
        json!({ "ok": result.is_ok(), "message": result.unwrap_or_else(|error| error) })
    }
}

/// Chamado por `super::tool::register`, único chamador de produção.
pub(super) fn register(store: Arc<ConfigStore>) {
    registry().register("mika.character", Arc::new(CharacterTestConnection { store }));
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
            let path = std::env::temp_dir().join(format!("mika-character-plugin-test-{}-{unique}", std::process::id()));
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
    async fn passes_with_the_saved_name_in_the_prompt_and_fails_without_one() {
        let dir = TempDir::new();
        let store = ConfigStore::open(&dir.0, crate::config::schemas::registry()).unwrap();
        store.set("character.name", json!("Zefirina")).unwrap();
        let message = run(&store).await.unwrap();
        assert!(message.contains("Zefirina"), "{message}");

        store.set("character.name", json!("  ")).unwrap();
        assert!(run(&store).await.unwrap_err().contains("sem nome"));
    }
}
