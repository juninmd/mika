//! "Mapa das suas descobertas" (roadmap #2): o que a tool `game_knowledge` (`memorize_location`)
//! gravou em `game_locations`, servido à tela por `mika:plugin-rpc`. Só lê o que já foi registrado,
//! nunca um walkthrough: área que o usuário não visitou não existe aqui.
//!
//! - `discoveries:games` — jogos com local salvo, o da descoberta mais recente primeiro.
//! - `discoveries:list { game }` — os locais do jogo na ordem em que foram descobertos.

use std::sync::Arc;

use async_trait::async_trait;
use serde::Serialize;
use serde_json::Value;

use crate::modules::plugins::rpc::{registry, RpcHandler};

use super::session_db::SessionDb;
use super::session_memory::SessionMemory;

const PLUGIN_ID: &str = "mika.gamer-companion";

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredGame {
    pub game: String,
    pub places: i64,
    pub last_at: String,
}

/// Desempate por `rowid` pelo mesmo motivo de `game_locations::find_locations`: dois locais no mesmo
/// milissegundo deixavam a ordem por `created_at` livre.
pub fn discovered_games(db: &SessionDb) -> Result<Vec<DiscoveredGame>, String> {
    let conn = db.lock()?;
    let mut stmt = conn
        .prepare(
            "SELECT game_name, COUNT(*), MAX(created_at) FROM game_locations GROUP BY game_name \
             ORDER BY MAX(created_at) DESC, MAX(rowid) DESC",
        )
        .map_err(|e| format!("discovered games: {e}"))?;
    let rows = stmt
        .query_map([], |row| Ok(DiscoveredGame { game: row.get(0)?, places: row.get(1)?, last_at: row.get(2)? }))
        .map_err(|e| format!("discovered games: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>().map_err(|e| format!("discovered games: {e}"))
}

struct Games {
    memory: Arc<SessionMemory>,
}

#[async_trait]
impl RpcHandler for Games {
    async fn call(&self, _args: Value) -> Result<Value, String> {
        serde_json::to_value(self.memory.discovered_games()?).map_err(|e| e.to_string())
    }
}

struct Journey {
    memory: Arc<SessionMemory>,
}

#[async_trait]
impl RpcHandler for Journey {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let game = args.get("game").and_then(Value::as_str).map(str::trim).filter(|g| !g.is_empty()).ok_or("game ausente")?;
        let mut places = self.memory.find_locations(game, None)?;
        places.reverse();
        serde_json::to_value(places).map_err(|e| e.to_string())
    }
}

pub(super) fn register(memory: Arc<SessionMemory>) {
    let registry = registry();
    registry.register(PLUGIN_ID, "discoveries:games", Arc::new(Games { memory: Arc::clone(&memory) }));
    registry.register(PLUGIN_ID, "discoveries:list", Arc::new(Journey { memory }));
}

#[cfg(test)]
#[path = "discoveries_tests.rs"]
mod tests;
