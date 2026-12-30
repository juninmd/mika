//! `mika:plugin-test` for the brain tab: reads the memory database, composes the prompt a turn would
//! use and counts the tools. The model itself belongs to the `llm` tab's test.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::memory::episodic::EpisodicMemoryService;
use crate::modules::settings::plugin_test::{registry, TestConnection};

async fn run(store: &ConfigStore, memory: Option<EpisodicMemoryService<'_>>) -> Result<String, String> {
    let memories = memory.ok_or("O banco de memória não abriu.")?.count().map_err(|error| format!("A memória não respondeu: {error}"))?;
    super::persona::compose_system_prompt(store, "", &[]).await.map_err(|error| format!("O prompt da Mika não foi montado: {error}"))?;
    let tools = crate::modules::tools::registry().get_all().len();
    if tools == 0 {
        return Err("Nenhuma ferramenta foi registrada.".into());
    }
    Ok(format!("Memória lida ({memories} lembrança(s)), prompt montado e {tools} ferramenta(s) prontas."))
}

struct BrainTestConnection {
    store: Arc<ConfigStore>,
}

#[async_trait]
impl TestConnection for BrainTestConnection {
    async fn call(&self, _prompt: Option<&str>) -> Value {
        let result = run(&self.store, crate::modules::memory::episodic_reader()).await;
        json!({ "ok": result.is_ok(), "message": result.unwrap_or_else(|error| error) })
    }
}

/// Called by `super::register`, the only production caller.
pub(super) fn register(store: Arc<ConfigStore>) {
    registry().register("mika.brain", Arc::new(BrainTestConnection { store }));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::memory::MemoryStore;

    #[tokio::test]
    async fn reads_the_memory_and_fails_named_when_it_never_opened() {
        let dir = std::env::temp_dir().join(format!("mika-brain-plugin-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
        super::super::tools::register_config_free_tools();
        let memory = MemoryStore::open_in_memory().unwrap();

        let message = run(&store, Some(EpisodicMemoryService::new(&memory))).await;
        let closed = run(&store, None).await;
        let _ = std::fs::remove_dir_all(&dir);

        assert!(message.as_ref().is_ok_and(|text| text.contains("0 lembrança(s)")), "{message:?}");
        assert!(closed.unwrap_err().contains("banco de memória não abriu"));
    }
}
