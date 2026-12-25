//! RPCs da conversa durante um minijogo: `mini-game:lines` gera as falas da partida e
//! `mini-game:say` diz uma delas em voz alta na hora do lance.

use std::sync::{Arc, Mutex};

use async_trait::async_trait;
use serde_json::{json, Value};

use super::game_moment_commentary::LiveCommentGenerator;
use super::minigame_lines::{generate_minigame_lines, LineRequest, MAX_LINE_CHARS};
use super::rpc::PLUGIN_ID;
use super::session_memory::SessionMemory;
use crate::config::store::ConfigStore;
use crate::events::{bus, EventKey};
use crate::modules::plugins::rpc::{registry, RpcHandler};

/// Entre duas falas comuns: os lances vêm mais rápido do que ela consegue dizer, e a fila de voz
/// comentaria a jogada passada. O grito de um pedido nunca espera.
const LINE_FLOOR_MS: u64 = 6_000;

/// `lines: null` quando o modelo falha: o jogo segue e a tela diz que as falas estão indisponíveis.
struct MiniGameLinesHandler {
    config: Arc<ConfigStore>,
    memory: Arc<SessionMemory>,
}

#[async_trait]
impl RpcHandler for MiniGameLinesHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let text = |key: &str| args.get(key).and_then(Value::as_str).unwrap_or_default();
        let score = |who: &str| args.pointer(&format!("/score/{who}")).and_then(Value::as_u64).unwrap_or(0);
        let request = LineRequest {
            game: text("game"),
            variant: text("variant"),
            user_score: score("user"),
            mika_score: score("mika"),
            rivalry: super::minigame_history::for_prompt(self.memory.db(), text("game")),
        };
        let generator = LiveCommentGenerator::new(Arc::clone(&self.config));
        Ok(json!({ "lines": generate_minigame_lines(&self.config, &generator, &request).await }))
    }
}

/// `true` quando a fala pode sair agora; grito sempre pode.
fn take_turn(last_ms: &mut u64, shout: bool, now_ms: u64) -> bool {
    if !shout && now_ms.saturating_sub(*last_ms) < LINE_FLOOR_MS {
        return false;
    }
    *last_ms = now_ms;
    true
}

fn now_ms() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}

#[derive(Default)]
struct MiniGameSay {
    last_ms: Mutex<u64>,
}

#[async_trait]
impl RpcHandler for MiniGameSay {
    /// Mudo e `voice.ttsEnabled` são checados no funil de fala (`speak_tool::run_speak`).
    async fn call(&self, args: Value) -> Result<Value, String> {
        let text = args.get("text").and_then(Value::as_str).map(str::trim).unwrap_or_default();
        if text.is_empty() || text.chars().count() > MAX_LINE_CHARS {
            return Err("mini-game:say needs a short text".to_string());
        }
        let shout = args.get("shout").and_then(Value::as_bool).unwrap_or(false);
        let spoken = take_turn(&mut self.last_ms.lock().unwrap_or_else(|e| e.into_inner()), shout, now_ms());
        if spoken {
            let delivery = if shout { "shout" } else { "normal" };
            bus().publish(EventKey::SpeechRequest, json!({ "text": text, "origin": "mini-game", "delivery": delivery }));
        }
        Ok(json!({ "spoken": spoken }))
    }
}

/// Cartas na mão dela no truco, para o avatar segurar o mesmo número na janela principal.
struct MiniGameHand;

const MAX_HELD_CARDS: u64 = 3;

#[async_trait]
impl RpcHandler for MiniGameHand {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let count = args.get("count").and_then(Value::as_u64).filter(|count| *count <= MAX_HELD_CARDS);
        let count = count.ok_or("mini-game:hand needs a count from 0 to 3")?;
        bus().publish(EventKey::HeldCards, json!({ "count": count }));
        Ok(Value::Null)
    }
}

/// O objeto com que ela joga, na mão direita do avatar. Espelha `AVATAR_TABLE_TOOLS` do SDK.
struct MiniGameTool;

const TABLE_TOOLS: [&str; 5] = ["pen", "racket", "checker", "king", "card"];

#[async_trait]
impl RpcHandler for MiniGameTool {
    /// `tool: null` guarda o objeto; `move` é um lance com ele.
    async fn call(&self, args: Value) -> Result<Value, String> {
        let is_move = args.get("move").and_then(Value::as_bool).unwrap_or(false);
        let tool = args.get("tool").cloned().unwrap_or(Value::Null);
        let known = tool.as_str().is_some_and(|name| TABLE_TOOLS.contains(&name));
        if !known && (is_move || !tool.is_null()) {
            return Err("mini-game:tool needs a known tool".to_string());
        }
        bus().publish(EventKey::TableTool, json!({ "tool": tool, "move": is_move }));
        Ok(Value::Null)
    }
}

pub(super) fn register(config: Arc<ConfigStore>, memory: Arc<SessionMemory>) {
    registry().register(PLUGIN_ID, "mini-game:lines", Arc::new(MiniGameLinesHandler { config, memory }));
    super::minigame_poses::register();
    super::minigame_voice::register();
    registry().register(PLUGIN_ID, "mini-game:say", Arc::new(MiniGameSay::default()));
    registry().register(PLUGIN_ID, "mini-game:hand", Arc::new(MiniGameHand));
    registry().register(PLUGIN_ID, "mini-game:tool", Arc::new(MiniGameTool));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_shout_never_waits_but_ordinary_lines_keep_their_distance() {
        let mut last = 0;
        assert!(take_turn(&mut last, false, 100_000));
        assert!(!take_turn(&mut last, false, 103_000), "lance seguinte rápido demais");
        assert!(take_turn(&mut last, true, 103_000), "pedido de truco sempre grita");
        assert!(!take_turn(&mut last, false, 108_000), "o grito também ocupa a vez");
        assert!(take_turn(&mut last, false, 109_000));
    }

    /// A tela só enxerga `{ spoken }`; quem fala é o assinante de `SpeechRequest`, que precisa saber
    /// que é um grito.
    #[tokio::test]
    async fn a_shout_reaches_the_voice_marked_as_a_shout() {
        let mut sub = bus().subscribe();
        let line = "TRUUUCO, teste do grito!";
        let reply = MiniGameSay::default().call(json!({ "text": line, "shout": true })).await.unwrap();
        assert_eq!(reply, json!({ "spoken": true }));
        let deadline = tokio::time::Instant::now() + std::time::Duration::from_secs(2);
        loop {
            match tokio::time::timeout_at(deadline, sub.recv()).await {
                Ok(Some(e)) if e.key == EventKey::SpeechRequest && e.payload["text"] == json!(line) => {
                    assert_eq!(e.payload["delivery"], json!("shout"));
                    return;
                }
                Ok(Some(_)) => continue,
                _ => panic!("SpeechRequest não publicado"),
            }
        }
    }

    #[tokio::test]
    async fn a_hand_larger_than_truco_deals_is_refused() {
        assert!(MiniGameHand.call(json!({ "count": 3 })).await.is_ok());
        assert!(MiniGameHand.call(json!({ "count": 4 })).await.is_err());
        assert!(MiniGameHand.call(json!({ "count": -1 })).await.is_err());
        assert!(MiniGameHand.call(json!({})).await.is_err());
    }

    #[tokio::test]
    async fn only_a_tool_the_avatar_can_hold_gets_through() {
        for tool in TABLE_TOOLS {
            assert!(MiniGameTool.call(json!({ "tool": tool, "move": true })).await.is_ok());
        }
        assert!(MiniGameTool.call(json!({ "tool": null })).await.is_ok(), "guardar o objeto");
        assert!(MiniGameTool.call(json!({ "tool": null, "move": true })).await.is_err());
        assert!(MiniGameTool.call(json!({ "tool": "sword" })).await.is_err());
        assert!(MiniGameTool.call(json!({ "tool": 3 })).await.is_err());
    }

    /// Um nome que só existe de um lado some sem erro: o avatar não monta o objeto.
    #[test]
    fn the_tools_are_the_ones_the_sdk_declares() {
        let sdk = include_str!("../../../../../../packages/sdk/src/contracts/types/avatar-types.ts");
        let list = sdk.split_once("AVATAR_TABLE_TOOLS = [").and_then(|(_, rest)| rest.split_once(']')).unwrap().0;
        let declared: Vec<&str> = list.split(',').map(|name| name.trim().trim_matches('\'')).collect();
        assert_eq!(declared, TABLE_TOOLS);
    }

    #[tokio::test]
    async fn an_empty_or_runaway_text_is_refused() {
        let say = MiniGameSay::default();
        assert!(say.call(json!({ "text": "  " })).await.is_err());
        assert!(say.call(json!({ "text": "a".repeat(MAX_LINE_CHARS + 1) })).await.is_err());
    }
}
