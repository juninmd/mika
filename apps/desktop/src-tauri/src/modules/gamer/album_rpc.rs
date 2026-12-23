//! `album:*` de `mika:plugin-rpc` — o card "Álbum de momentos" do painel do Gamer Companion. Ver
//! [`super::album`] para o que é o álbum.

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use crate::config::store::ConfigStore;
use crate::modules::plugins::rpc::{registry, RpcHandler};

use super::album;
use super::game_moment_commentary::{CommentGenerator, LiveCommentGenerator};
use super::session_memory::SessionMemory;
use super::session_types::GameEvent;

const PLUGIN_ID: &str = "mika.gamer-companion";

fn text_arg<'a>(args: &'a Value, key: &str) -> Result<&'a str, String> {
    args.get(key).and_then(Value::as_str).map(str::trim).filter(|s| !s.is_empty()).ok_or_else(|| format!("{key} ausente"))
}

/// O evento `index` da sessão `sessionId`: a em andamento (ainda só em memória) ou uma já gravada.
fn session_event(memory: &SessionMemory, session_id: &str, index: usize) -> Result<(String, GameEvent), String> {
    let session = match memory.current_session().filter(|s| s.id == session_id) {
        Some(current) => current,
        None => memory.session_by_id(session_id)?.ok_or("sessão não encontrada")?,
    };
    let event = session.events.get(index).cloned().ok_or("evento não encontrado")?;
    Ok((session.game_name, event))
}

struct List(Arc<SessionMemory>);

#[async_trait]
impl RpcHandler for List {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        Ok(json!(album::list(self.0.db())?))
    }
}

struct Add(Arc<SessionMemory>);

#[async_trait]
impl RpcHandler for Add {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let index = args.get("index").and_then(Value::as_u64).ok_or("index ausente")? as usize;
        let (game, event) = session_event(&self.0, text_arg(&args, "sessionId")?, index)?;
        Ok(json!(album::add(self.0.db(), &game, &event)?))
    }
}

struct Caption(Arc<SessionMemory>);

#[async_trait]
impl RpcHandler for Caption {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let caption = args.get("caption").and_then(Value::as_str).ok_or("caption ausente")?;
        if !album::set_caption(self.0.db(), text_arg(&args, "id")?, caption)? {
            return Err("momento não encontrado".into());
        }
        Ok(json!(album::get(self.0.db(), text_arg(&args, "id")?)?))
    }
}

struct Remove(Arc<SessionMemory>);

#[async_trait]
impl RpcHandler for Remove {
    async fn call(&self, args: Value) -> Result<Value, String> {
        Ok(json!({ "removed": album::remove(self.0.db(), text_arg(&args, "id")?)? }))
    }
}

/// A Mika escreve a legenda (LLM). Falhou: o cartão fica como estava e o erro chega à tela.
pub(super) struct Narrate {
    pub memory: Arc<SessionMemory>,
    pub store: Arc<ConfigStore>,
    pub generator: Arc<dyn CommentGenerator>,
}

#[async_trait]
impl RpcHandler for Narrate {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let id = text_arg(&args, "id")?;
        let moment = album::get(self.memory.db(), id)?.ok_or("momento não encontrado")?;
        let caption = album::narrate(&self.store, self.generator.as_ref(), &moment).await?;
        album::set_caption(self.memory.db(), id, &caption)?;
        Ok(json!(album::get(self.memory.db(), id)?))
    }
}

pub(super) fn register(memory: Arc<SessionMemory>, config: Arc<ConfigStore>) {
    let registry = registry();
    registry.register(PLUGIN_ID, "album:list", Arc::new(List(Arc::clone(&memory))));
    registry.register(PLUGIN_ID, "album:add", Arc::new(Add(Arc::clone(&memory))));
    registry.register(PLUGIN_ID, "album:caption", Arc::new(Caption(Arc::clone(&memory))));
    registry.register(PLUGIN_ID, "album:remove", Arc::new(Remove(Arc::clone(&memory))));
    let generator = Arc::new(LiveCommentGenerator::new(Arc::clone(&config)));
    registry.register(PLUGIN_ID, "album:narrate", Arc::new(Narrate { memory, store: config, generator }));
}

#[cfg(test)]
#[path = "album_rpc_tests.rs"]
mod tests;
