//! Zoeira da Mika na mesa de truco: um lote de falas por partida, gerado pelo LLM (mesmo
//! `CommentGenerator` do comentário de momento de jogo). Falhou ou veio vazio: `None`, e a mesa
//! mostra "Provocações indisponíveis" — nunca uma frase fixa no lugar da do modelo.

use std::collections::HashMap;

use serde_json::Value;

use super::game_moment_commentary::CommentGenerator;
use super::truco_round::TrucoTaunts;
use crate::config::store::ConfigStore;
use crate::modules::chat::load_prompt_no_handle;

const MAX_LINES: usize = 6;
const MAX_LINE_CHARS: usize = 140;

fn lines(value: Option<&Value>) -> Vec<String> {
    let Some(Value::Array(items)) = value else { return Vec::new() };
    items
        .iter()
        .filter_map(Value::as_str)
        .map(str::trim)
        .filter(|line| !line.is_empty() && line.chars().count() <= MAX_LINE_CHARS)
        .take(MAX_LINES)
        .map(str::to_string)
        .collect()
}

/// Lê o primeiro objeto JSON da resposta (modelos costumam embrulhar em cerca ou prosa).
pub(super) fn parse_taunts(text: &str) -> Option<TrucoTaunts> {
    let start = text.find('{')?;
    let end = text.rfind('}')?;
    let object: Value = serde_json::from_str(text.get(start..=end)?).ok()?;
    let taunts = TrucoTaunts {
        taunts: lines(object.get("taunts")),
        win_taunts: lines(object.get("winTaunts")),
        lose_taunts: lines(object.get("loseTaunts")),
        ..TrucoTaunts::default()
    };
    let any = !(taunts.taunts.is_empty() && taunts.win_taunts.is_empty() && taunts.lose_taunts.is_empty());
    any.then_some(taunts)
}

fn variant_label(variant: &str) -> &'static str {
    if variant == "mineiro" { "mineiro" } else { "paulista" }
}

fn render_prompt(store: &ConfigStore, variant: &str) -> Result<String, String> {
    let aggressiveness = store.get("gamer-companion.backseatAggressiveness").and_then(|v| v.as_f64()).unwrap_or(40.0);
    let vars: HashMap<String, String> = [
        ("variant".to_string(), variant_label(variant).to_string()),
        ("aggressiveness".to_string(), aggressiveness.to_string()),
        ("language".to_string(), crate::config::locale::app_language(store)),
    ]
    .into_iter()
    .collect();
    load_prompt_no_handle("gamer-companion", "truco-taunts", &vars)
}

/// Gera a zoeira de uma partida. `None` quando o prompt, o LLM ou a resposta falham (com log).
pub async fn generate_truco_taunts(store: &ConfigStore, generator: &dyn CommentGenerator, variant: &str) -> Option<TrucoTaunts> {
    let prompt = render_prompt(store, variant).map_err(|e| log::error!("zoeira do truco sem prompt: {e}")).ok()?;
    let text = generator.generate(&prompt).await.map_err(|e| log::warn!("geração da zoeira do truco falhou: {e}")).ok()?;
    let parsed = parse_taunts(&text);
    if parsed.is_none() {
        log::warn!("zoeira do truco: resposta do modelo sem falas utilizáveis");
    }
    parsed
}

#[cfg(test)]
#[path = "truco_taunts_tests.rs"]
mod tests;
