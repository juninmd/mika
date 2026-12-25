//! O corpo da Mika reage a cada lance de minijogo, mesmo quando ela não fala: a voz espera a vez
//! (`mini-game:say`), o rosto não. Mesmos nomes de pose da tool `avatar` (`EXPRESSIONS`).

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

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

/// O sinal que ela mostra no jokenpô, com os gestos que o corpo já sabe fazer: punho, mão aberta e dois dedos.
fn sign_pose(sign: &str) -> Option<&'static str> {
    Some(match sign {
        "rock" => "fist-pump",
        "paper" => "wave",
        "scissors" => "peace",
        _ => return None,
    })
}

/// O braço leva cerca de 1 s para subir, o tempo do "Jo, ken, pô!"; depois o sinal precisa ser visto
/// antes de a reação ao resultado tomar o corpo.
const SIGN_HOLD: Duration = Duration::from_millis(2_300);

#[derive(Default)]
struct MiniGameSign {
    shown_at: Arc<Mutex<Option<Instant>>>,
}

#[async_trait]
impl RpcHandler for MiniGameSign {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let sign = args.get("sign").and_then(Value::as_str).unwrap_or_default();
        let pose = sign_pose(sign).ok_or_else(|| format!("mini-game:sign does not know the sign '{sign}'"))?;
        *self.shown_at.lock().unwrap_or_else(|e| e.into_inner()) = Some(Instant::now());
        strike_pose(pose);
        Ok(json!({ "pose": pose }))
    }
}

/// Quanto a reação ainda espera pelo sinal que ela está mostrando.
fn sign_time_left(shown_at: Option<Instant>, now: Instant) -> Duration {
    shown_at.map_or(Duration::ZERO, |at| SIGN_HOLD.saturating_sub(now.saturating_duration_since(at)))
}

struct MiniGameReact {
    sign_shown_at: Arc<Mutex<Option<Instant>>>,
}

#[async_trait]
impl RpcHandler for MiniGameReact {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let beat = args.get("beat").and_then(Value::as_str).unwrap_or_default();
        let pose = beat_pose(beat).ok_or_else(|| format!("mini-game:react does not know the beat '{beat}'"))?;
        let shown_at = *self.sign_shown_at.lock().unwrap_or_else(|e| e.into_inner());
        let wait = sign_time_left(shown_at, Instant::now());
        tokio::spawn(async move {
            tokio::time::sleep(wait).await;
            strike_pose(pose);
        });
        Ok(json!({ "pose": pose }))
    }
}

pub(super) fn register() {
    let sign = MiniGameSign::default();
    let sign_shown_at = Arc::clone(&sign.shown_at);
    registry().register(PLUGIN_ID, "mini-game:sign", Arc::new(sign));
    registry().register(PLUGIN_ID, "mini-game:react", Arc::new(MiniGameReact { sign_shown_at }));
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
    async fn an_unknown_beat_or_sign_is_refused() {
        let react = MiniGameReact { sign_shown_at: Arc::default() };
        assert!(react.call(json!({ "beat": "flipTable" })).await.is_err());
        assert!(react.call(json!({})).await.is_err());
        assert!(MiniGameSign::default().call(json!({ "sign": "lizard" })).await.is_err());
    }

    /// Sem a espera, a reação ao resultado baixa o braço dela antes de o jogador ver o sinal.
    #[test]
    fn a_reaction_waits_for_the_sign_and_only_for_it() {
        let shown = Instant::now();
        assert_eq!(sign_time_left(Some(shown), shown + Duration::from_millis(960)), Duration::from_millis(1_340));
        assert_eq!(sign_time_left(Some(shown), shown + SIGN_HOLD * 3), Duration::ZERO);
        assert_eq!(sign_time_left(None, shown), Duration::ZERO);
    }

    #[test]
    fn the_three_signs_are_different_poses_the_avatar_knows() {
        let poses = ["rock", "paper", "scissors"].map(|sign| sign_pose(sign).unwrap());
        assert!(poses.iter().all(|pose| EXPRESSIONS.contains(pose)));
        assert!(poses[0] != poses[1] && poses[1] != poses[2] && poses[0] != poses[2]);
    }
}
