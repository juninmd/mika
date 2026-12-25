//! Placar geral entre o usuário e a Mika em cada minijogo. Guarda só quem venceu e quando; é o que a
//! deixa lembrar da rivalidade ("três seguidas!") e o que a tela mostra embaixo dos jogos.
//!
//! Mesma conexão de [`SessionDb`]; a tabela entra pela migração v3 de `session_db.rs`.

use std::sync::Arc;

use async_trait::async_trait;
use rusqlite::params;
use serde::Serialize;
use serde_json::{json, Value};

use super::iso_time::{format_iso8601, now_ms};
use super::play_minigame_tool::KNOWN_GAME_IDS;
use super::rpc::PLUGIN_ID;
use super::session_db::SessionDb;
use super::session_memory::SessionMemory;
use crate::modules::plugins::rpc::{registry, RpcHandler};

pub(super) const CREATE_MATCHES: &str = "
    CREATE TABLE IF NOT EXISTS mini_game_matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        game TEXT NOT NULL,
        result TEXT NOT NULL,
        played_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS mini_game_matches_by_game ON mini_game_matches (game, id)
";

/// Uma sequência curta é coincidência; a partir daqui vira assunto.
const STREAK_WORTH_SAYING: u64 = 3;

#[derive(Debug, Default, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Rivalry {
    pub user_wins: u64,
    pub mika_wins: u64,
    pub draws: u64,
    /// Vitórias seguidas de quem venceu por último; empate interrompe.
    pub streak: u64,
    pub streak_is_mika: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MatchRow {
    pub game: String,
    pub result: String,
    pub played_at: String,
}

fn add(db: &SessionDb, game: &str, result: &str) -> Result<(), String> {
    db.lock()?
        .execute(
            "INSERT INTO mini_game_matches (game, result, played_at) VALUES (?1, ?2, ?3)",
            params![game, result, format_iso8601(now_ms())],
        )
        .map(|_| ())
        .map_err(|e| format!("mini game match: {e}"))
}

/// O placar inteiro sai de uma contagem e a sequência, das partidas depois do último resultado
/// diferente: nada disso lê a tabela toda para a memória.
pub fn rivalry(db: &SessionDb, game: &str) -> Result<Rivalry, String> {
    let conn = db.lock()?;
    let mut read = conn
        .prepare_cached(
            "WITH played AS (SELECT id, result FROM mini_game_matches WHERE game = ?1),
                  last AS (SELECT result FROM played ORDER BY id DESC LIMIT 1)
             SELECT COALESCE(SUM(result = 'win'), 0), COALESCE(SUM(result = 'lose'), 0), COALESCE(SUM(result = 'draw'), 0),
                    COALESCE(SUM(id > COALESCE((SELECT MAX(id) FROM played WHERE result <> (SELECT result FROM last)), 0)), 0),
                    COALESCE((SELECT result FROM last), '')
             FROM played",
        )
        .map_err(|e| format!("mini game rivalry: {e}"))?;
    read.query_row(params![game], |row| {
        let last: String = row.get(4)?;
        Ok(Rivalry {
            user_wins: row.get::<_, i64>(0)? as u64,
            mika_wins: row.get::<_, i64>(1)? as u64,
            draws: row.get::<_, i64>(2)? as u64,
            streak: if last == "draw" { 0 } else { row.get::<_, i64>(3)? as u64 },
            streak_is_mika: last == "lose",
        })
    })
    .map_err(|e| format!("mini game rivalry: {e}"))
}

/// Tudo o que foi guardado, para a exportação de dados do usuário.
pub fn all_matches(db: &SessionDb) -> Result<Vec<MatchRow>, String> {
    let conn = db.lock()?;
    let mut read = conn
        .prepare("SELECT game, result, played_at FROM mini_game_matches ORDER BY id")
        .map_err(|e| format!("mini game matches: {e}"))?;
    let rows = read
        .query_map([], |row| Ok(MatchRow { game: row.get(0)?, result: row.get(1)?, played_at: row.get(2)? }))
        .map_err(|e| format!("mini game matches: {e}"))?;
    rows.collect::<Result<_, _>>().map_err(|e| format!("mini game matches: {e}"))
}

/// No truco cada mão manda um resultado, mas só a partida inteira conta no placar geral.
fn counts(args: &Value) -> Option<(&str, &str)> {
    let game = args.get("game").and_then(Value::as_str).filter(|game| KNOWN_GAME_IDS.contains(game))?;
    let result = args.get("result").and_then(Value::as_str).filter(|r| ["win", "lose", "draw"].contains(r))?;
    let is_over = game != "truco" || args.get("matchOver").and_then(Value::as_bool) == Some(true);
    is_over.then_some((game, result))
}

fn record_match(db: &SessionDb, args: &Value) -> Result<String, String> {
    let Some((game, result)) = counts(args) else { return Ok(String::new()) };
    add(db, game, result)?;
    let all = rivalry(db, game)?;
    let mut fact = format!(" Placar geral entre vocês: você {} x {} Mika.", all.user_wins, all.mika_wins);
    if all.streak >= STREAK_WORTH_SAYING {
        let who = if all.streak_is_mika { "a Mika venceu" } else { "você venceu" };
        fact.push_str(&format!(" É a {}ª vez seguida que {who}.", all.streak));
    }
    Ok(fact)
}

/// Guarda o resultado e devolve o placar geral para o comentário da Mika. Sem banco, a partida segue.
pub(super) fn record(db: &SessionDb, args: &Value) -> String {
    record_match(db, args).unwrap_or_else(|error| {
        log::warn!("placar geral do minijogo não gravado: {error}");
        String::new()
    })
}

/// A rivalidade como ela entra no prompt das falas; vazia antes da primeira partida.
pub(super) fn for_prompt(db: &SessionDb, game: &str) -> String {
    let all = rivalry(db, game).unwrap_or_else(|error| {
        log::warn!("placar geral do minijogo não lido: {error}");
        Rivalry::default()
    });
    if all.user_wins + all.mika_wins == 0 {
        return "this is your first match of this game together".to_string();
    }
    let mut text = format!("the user has won {} times and you {} times", all.user_wins, all.mika_wins);
    if all.streak >= STREAK_WORTH_SAYING {
        let who = if all.streak_is_mika { "you" } else { "the user" };
        text.push_str(&format!(", and {who} won the last {} in a row", all.streak));
    }
    text
}

struct MiniGameRivalry(Arc<SessionMemory>);

#[async_trait]
impl RpcHandler for MiniGameRivalry {
    async fn call(&self, args: Value) -> Result<Value, String> {
        let game = args.get("game").and_then(Value::as_str).ok_or("mini-game:rivalry needs a game")?;
        Ok(json!(rivalry(self.0.db(), game)?))
    }
}

pub(super) fn register(memory: Arc<SessionMemory>) {
    registry().register(PLUGIN_ID, "mini-game:rivalry", Arc::new(MiniGameRivalry(memory)));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn played(results: &[&str]) -> SessionDb {
        let db = SessionDb::open_in_memory().unwrap();
        for result in results {
            add(&db, "pong", result).unwrap();
        }
        db
    }

    #[test]
    fn the_streak_is_what_happened_since_the_last_different_result() {
        let all = rivalry(&played(&["win", "lose", "lose", "lose"]), "pong").unwrap();
        assert_eq!(all, Rivalry { user_wins: 1, mika_wins: 3, draws: 0, streak: 3, streak_is_mika: true });
        assert_eq!(rivalry(&played(&["win", "win"]), "pong").unwrap().streak, 2);
        assert_eq!(rivalry(&played(&["win", "win", "draw"]), "pong").unwrap().streak, 0, "empate interrompe");
        assert_eq!(rivalry(&played(&[]), "pong").unwrap(), Rivalry::default());
    }

    #[test]
    fn each_game_has_its_own_record() {
        let db = played(&["win"]);
        add(&db, "checkers", "lose").unwrap();
        assert_eq!(rivalry(&db, "pong").unwrap().mika_wins, 0);
        assert_eq!(rivalry(&db, "checkers").unwrap().mika_wins, 1);
    }

    /// Uma partida de truco tem até 23 mãos: contar cada uma inflaria o placar.
    #[test]
    fn a_truco_hand_does_not_count_until_the_match_is_over() {
        let db = SessionDb::open_in_memory().unwrap();
        assert_eq!(record(&db, &json!({ "game": "truco", "result": "win", "matchOver": false })), "");
        assert_eq!(rivalry(&db, "truco").unwrap(), Rivalry::default());
        let fact = record(&db, &json!({ "game": "truco", "result": "win", "matchOver": true }));
        assert_eq!(fact, " Placar geral entre vocês: você 1 x 0 Mika.");
    }

    #[test]
    fn the_comment_only_mentions_a_streak_long_enough_to_matter() {
        let db = played(&["lose"]);
        let lost = json!({ "game": "pong", "result": "lose" });
        assert!(!record(&db, &lost).contains("seguida"));
        assert!(record(&db, &lost).ends_with("É a 3ª vez seguida que a Mika venceu."));
        assert!(for_prompt(&db, "pong").ends_with("and you won the last 3 in a row"));
    }

    #[test]
    fn unknown_games_and_results_are_never_stored() {
        let db = SessionDb::open_in_memory().unwrap();
        record(&db, &json!({ "game": "xadrez", "result": "win" }));
        record(&db, &json!({ "game": "pong", "result": "hack" }));
        assert!(all_matches(&db).unwrap().is_empty());
    }

    #[test]
    fn erasing_my_data_erases_the_record_too() {
        let db = played(&["win", "lose"]);
        assert_eq!(all_matches(&db).unwrap().len(), 2);
        db.clear_all().unwrap();
        assert_eq!(rivalry(&db, "pong").unwrap(), Rivalry::default());
    }
}
