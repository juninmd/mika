//! Falas da Mika durante um minijogo: um lote por partida, gerado pelo LLM (mesmo `CommentGenerator`
//! do comentário de momento de jogo), com um grupo de falas por lance. Pré-gerar é o que deixa a
//! reação sair na hora do lance. Falhou ou veio vazio: `None`, e a tela avisa — nunca uma frase fixa.

use std::collections::{BTreeMap, HashMap};

use serde_json::Value;

use super::game_moment_commentary::CommentGenerator;
use crate::config::store::ConfigStore;
use crate::modules::chat::load_prompt_no_handle;

const MAX_LINES: usize = 6;
pub(super) const MAX_LINE_CHARS: usize = 140;

/// Falas por lance (`"mikaScores"` → frases). As chaves são as de [`beats_of`].
pub type MiniGameLines = BTreeMap<&'static str, Vec<String>>;

/// Uma partida em andamento, do jeito que a tela a conhece.
pub struct LineRequest<'a> {
    pub game: &'a str,
    pub variant: &'a str,
    pub user_score: u64,
    pub mika_score: u64,
    /// O histórico entre os dois neste jogo (`minigame_history::for_prompt`).
    pub rivalry: String,
}

/// Lances que cada jogo comenta. O texto de cada um mora em `minigame-beats-<jogo>.md`.
pub(super) fn beats_of(game: &str) -> Option<&'static [&'static str]> {
    Some(match game {
        "truco" => &[
            "callTruco",
            "callSeis",
            "callNove",
            "callDoze",
            "mikaAccepts",
            "mikaFolds",
            "userFolds",
            "mikaWinsTrick",
            "userWinsTrick",
            "mikaWinsHand",
            "userWinsHand",
            "userSlow",
        ],
        "jokenpo" => &["mikaWins", "userWins", "tie", "userStreak", "userSlow"],
        "tictactoe" => &["mikaBlocks", "mikaThreatens", "tie", "userSlow"],
        "checkers" => &["mikaCaptures", "mikaChain", "userCaptures", "mikaKing", "userKing", "userSlow"],
        "pong" => &["mikaScores", "userScores", "longRally", "matchPoint"],
        _ => return None,
    })
}

/// Um grito de pedido só vale se disser o que está sendo pedido.
fn call_word(beat: &str) -> Option<&'static str> {
    match beat {
        "callTruco" => Some("truco"),
        "callSeis" => Some("seis"),
        "callNove" => Some("nove"),
        "callDoze" => Some("doze"),
        _ => None,
    }
}

/// "TRUUUCO" → "truco": o grito esticado ainda é o pedido.
fn squeeze(line: &str) -> String {
    let mut chars: Vec<char> = line.to_lowercase().chars().collect();
    chars.dedup();
    chars.into_iter().collect()
}

fn usable(beat: &str, line: &str) -> bool {
    let fits = !line.is_empty() && line.chars().count() <= MAX_LINE_CHARS;
    fits && call_word(beat).is_none_or(|word| squeeze(line).contains(word))
}

fn lines(beat: &str, value: Option<&Value>) -> Vec<String> {
    let Some(Value::Array(items)) = value else { return Vec::new() };
    items
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|line| usable(beat, line))
        .take(MAX_LINES)
        .map(str::to_string)
        .collect()
}

/// Lê o primeiro objeto JSON da resposta (modelos costumam embrulhar em cerca ou prosa).
fn parse_lines(beats: &[&'static str], text: &str) -> Option<MiniGameLines> {
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    let object: Value = serde_json::from_str(text.get(start..=end)?).ok()?;
    let pools: MiniGameLines =
        beats.iter().map(|beat| (*beat, lines(beat, object.get(*beat)))).filter(|(_, pool)| !pool.is_empty()).collect();
    (!pools.is_empty()).then_some(pools)
}

fn game_label(request: &LineRequest) -> &'static str {
    match (request.game, request.variant) {
        ("truco", "mineiro") => "Brazilian truco (mineiro)",
        ("truco", _) => "Brazilian truco (paulista)",
        ("jokenpo", _) => "rock, paper, scissors (jokenpô)",
        ("tictactoe", _) => "tic-tac-toe",
        ("checkers", _) => "Brazilian checkers (damas)",
        _ => "Pong",
    }
}

fn render_prompt(store: &ConfigStore, request: &LineRequest) -> Result<String, String> {
    let beats = load_prompt_no_handle("gamer-companion", &format!("minigame-beats-{}", request.game), &HashMap::new())?;
    let aggressiveness = store.get("gamer-companion.backseatAggressiveness").and_then(|v| v.as_f64()).unwrap_or(40.0);
    let vars: HashMap<String, String> = [
        ("game".to_string(), game_label(request).to_string()),
        ("beats".to_string(), beats.trim().to_string()),
        ("userScore".to_string(), request.user_score.to_string()),
        ("mikaScore".to_string(), request.mika_score.to_string()),
        ("rivalry".to_string(), request.rivalry.clone()),
        ("aggressiveness".to_string(), aggressiveness.to_string()),
        ("language".to_string(), crate::config::locale::app_language(store)),
    ]
    .into_iter()
    .collect();
    load_prompt_no_handle("gamer-companion", "minigame-lines", &vars)
}

/// Gera as falas de uma partida. `None` quando o jogo não existe ou o prompt, o LLM ou a resposta
/// falham (com log).
pub async fn generate_minigame_lines(
    store: &ConfigStore,
    generator: &dyn CommentGenerator,
    request: &LineRequest<'_>,
) -> Option<MiniGameLines> {
    let beats = beats_of(request.game)?;
    let prompt = render_prompt(store, request).map_err(|e| log::error!("falas de minijogo sem prompt: {e}")).ok()?;
    let text = generator.generate(&prompt).await.map_err(|e| log::warn!("geração das falas de minijogo falhou: {e}")).ok()?;
    let parsed = parse_lines(beats, &text);
    if parsed.is_none() {
        log::warn!("falas de minijogo: resposta do modelo sem falas utilizáveis");
    }
    parsed
}

#[cfg(test)]
#[path = "minigame_lines_tests.rs"]
mod tests;
