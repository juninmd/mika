use std::sync::Mutex;

use async_trait::async_trait;
use serde_json::{json, Value};

use super::*;
use crate::modules::brain::awareness::tension::GameTensionState;
use crate::modules::gamer::game_moment_commentary::{maybe_comment_on_game_moment, CommentGenerator, CommentaryState};
use crate::modules::gamer::gaming_state::GamingState;

fn store(styles: Value) -> ConfigStore {
    use std::sync::atomic::{AtomicU32, Ordering};
    static COUNTER: AtomicU32 = AtomicU32::new(0);
    let dir = std::env::temp_dir().join(format!("mika-companion-style-{}-{}", std::process::id(), COUNTER.fetch_add(1, Ordering::Relaxed)));
    std::fs::create_dir_all(&dir).unwrap();
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    store.set("gamer-companion.backseatGamingEnabled", json!(true)).unwrap();
    store.set(STYLE_BY_GAME_PATH, styles).unwrap();
    store
}

#[derive(Default)]
struct Recorder(Mutex<Vec<String>>);
#[async_trait]
impl CommentGenerator for Recorder {
    async fn generate(&self, prompt: &str) -> Result<String, String> {
        self.0.lock().unwrap().push(prompt.to_string());
        Ok("<|SMUG|> boa".into())
    }
}

async fn comment(state: &CommentaryState, store: &ConfigStore, gen: &Recorder, game: &str, moment: &str, at: u64) -> bool {
    let payload = json!({ "game": game, "type": moment, "description": "momento" });
    maybe_comment_on_game_moment(state, store, &GameTensionState::new(), &GamingState::new(), gen, &payload, at).await
}

fn state() -> CommentaryState {
    CommentaryState::with_history(Box::new(|_| true), Box::new(Vec::new))
}

#[test]
fn the_style_is_found_whatever_the_case_or_spacing_of_the_game_name() {
    let store = store(json!({ " Hollow Knight ": "quiet", "Hades": "playful", "Tunic": "nonsense" }));
    assert_eq!(style_for_game(&store, "hollow knight"), Some(CompanionStyle::Quiet));
    assert_eq!(style_for_game(&store, "HADES"), Some(CompanionStyle::Playful));
    assert_eq!(style_for_game(&store, "Tunic"), None, "valor desconhecido não vira estilo");
    assert_eq!(style_for_game(&store, "Celeste"), None);
}

#[tokio::test]
async fn a_quiet_game_only_speaks_on_victory_or_defeat_and_asks_for_a_gentle_line() {
    let store = store(json!({ "Hollow Knight": "quiet" }));
    let (state, gen) = (state(), Recorder::default());
    assert!(!comment(&state, &store, &gen, "Hollow Knight", "death", 1_000_000).await, "morte num jogo silencioso não comenta");
    assert!(!comment(&state, &store, &gen, "Hollow Knight", "achievement", 1_020_000).await);
    assert!(gen.0.lock().unwrap().is_empty(), "nem chegou a pedir ao modelo");
    assert!(comment(&state, &store, &gen, "Hollow Knight", "victory", 1_040_000).await);
    assert!(gen.0.lock().unwrap()[0].contains("QUIET"));
}

#[tokio::test]
async fn a_quiet_game_waits_twice_the_cooldown() {
    let store = store(json!({ "Hollow Knight": "quiet" }));
    let (state, gen) = (state(), Recorder::default());
    assert!(comment(&state, &store, &gen, "Hollow Knight", "victory", 1_000_000).await);
    assert!(!comment(&state, &store, &gen, "Hollow Knight", "victory", 1_000_000 + 61_000).await, "cooldown de 60s vira 120s");
    assert!(comment(&state, &store, &gen, "Hollow Knight", "victory", 1_000_000 + 121_000).await);
}

#[tokio::test]
async fn playful_and_helpful_change_the_tone_and_a_game_without_style_keeps_the_old_prompt() {
    let store = store(json!({ "Hades": "playful", "Elden Ring": "helpful" }));
    let gen = Recorder::default();
    assert!(comment(&state(), &store, &gen, "Hades", "death", 1_000_000).await);
    assert!(comment(&state(), &store, &gen, "Elden Ring", "death", 1_000_000).await);
    assert!(comment(&state(), &store, &gen, "Celeste", "death", 1_000_000).await);
    let prompts = gen.0.lock().unwrap();
    assert!(prompts[0].contains("PLAYFUL"), "{}", prompts[0]);
    assert!(prompts[1].contains("HELPFUL"), "{}", prompts[1]);
    assert!(!prompts[2].contains("Companion style"), "jogo sem escolha não muda: {}", prompts[2]);
}
