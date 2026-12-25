//! O corpo da Mika reage a cada lance de minijogo, mesmo quando ela não fala: a voz espera a vez
//! (`mini-game:say`), o rosto não. Mesmos nomes de pose da tool `avatar` (`EXPRESSIONS`).

use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::game_moment_commentary::strike_pose;
use super::rpc::PLUGIN_ID;
use crate::modules::plugins::rpc::{registry, RpcHandler};

/// Pose de um lance (as chaves de `minigame_lines::beats_of`). Fim de mão usa as mesmas poses de
/// `game_moment_commentary::moment_pose`, que comenta esse momento em voz alta.
pub(super) fn beat_pose(beat: &str) -> Option<&'static str> {
    Some(match beat {
        "callTruco" => "determined",
        "callSeis" => "fist-pump",
        "callNove" => "rage",
        "callDoze" => "evil",
        "mikaAccepts" | "mikaBlocks" | "mikaCaptures" => "smug",
        "mikaFolds" => "sigh",
        "userFolds" => "laugh",
        "mikaWinsTrick" => "wink",
        "userWinsTrick" => "pout",
        "mikaWinsHand" => "celebrate",
        "userWinsHand" => "slump",
        "mikaWins" => "victory",
        "userWins" => "facepalm",
        "tie" => "shrug",
        "userStreak" => "panic",
        "mikaThreatens" => "beckon",
        "mikaScores" => "fist-pump",
        "userScores" | "userCaptures" => "gasp",
        "longRally" => "focus",
        "userSlow" => "bored",
        "matchPoint" => "determined",
        "mikaChain" => "dab",
        "mikaKing" => "tada",
        "userKing" => "surprised",
        _ => return None,
    })
}

struct MiniGameReact;

#[async_trait]
impl RpcHandler for MiniGameReact {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let beat = args.get("beat").and_then(Value::as_str).unwrap_or_default();
        let pose = beat_pose(beat).ok_or_else(|| format!("mini-game:react does not know the beat '{beat}'"))?;
        strike_pose(pose);
        Ok(json!({ "pose": pose }))
    }
}

pub(super) fn register() {
    registry().register(PLUGIN_ID, "mini-game:react", Arc::new(MiniGameReact));
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::modules::features::character::model_inventory::EXPRESSIONS;
    use crate::modules::gamer::minigame_lines::beats_of;
    use crate::modules::gamer::play_minigame_tool::KNOWN_GAME_IDS;

    /// Lance novo sem pose deixaria a Mika parada, e pose fora do catálogo é ignorada pelo avatar.
    #[test]
    fn every_beat_of_every_game_has_a_pose_the_avatar_knows() {
        for game in KNOWN_GAME_IDS {
            for beat in beats_of(game).unwrap_or_else(|| panic!("{game} sem lances")) {
                let pose = beat_pose(beat).unwrap_or_else(|| panic!("{game}/{beat} sem pose"));
                assert!(EXPRESSIONS.contains(&pose), "{game}/{beat}: '{pose}' fora do catálogo");
            }
        }
    }

    #[tokio::test]
    async fn an_unknown_beat_is_refused() {
        assert!(MiniGameReact.call(json!({ "beat": "flipTable" })).await.is_err());
        assert!(MiniGameReact.call(json!({})).await.is_err());
    }
}
