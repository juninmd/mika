use super::*;
use async_trait::async_trait;
use std::sync::Mutex;

struct Recording {
    reply: Result<String, String>,
    prompts: Mutex<Vec<String>>,
}

#[async_trait]
impl CommentGenerator for Recording {
    async fn generate(&self, prompt: &str) -> Result<String, String> {
        self.prompts.lock().unwrap().push(prompt.to_string());
        self.reply.clone()
    }
}

fn recording(reply: Result<&str, &str>) -> Recording {
    Recording { reply: reply.map(str::to_string).map_err(str::to_string), prompts: Mutex::new(Vec::new()) }
}

fn store() -> ConfigStore {
    let dir = std::env::temp_dir().join(format!("mika-minigame-lines-{}-{:?}", std::process::id(), std::thread::current().id()));
    ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap()
}

fn request<'a>(game: &'a str, variant: &'a str) -> LineRequest<'a> {
    LineRequest { game, variant, user_score: 7, mika_score: 3, rivalry: "you won the last 4 in a row".to_string() }
}

fn parse(game: &str, text: &str) -> Option<MiniGameLines> {
    parse_lines(beats_of(game).unwrap(), text)
}

#[test]
fn reads_the_line_pools_even_inside_a_code_fence_and_drops_unknown_beats() {
    let text = "```json\n{\"mikaScores\":[\" Essa entrou! \"],\"userScores\":[\"Sorte.\"],\"hack\":[\"x\"]}\n```";
    let lines = parse("pong", text).expect("objeto válido");
    assert_eq!(lines["mikaScores"], vec!["Essa entrou!"]);
    assert_eq!(lines["userScores"], vec!["Sorte."]);
    assert!(!lines.contains_key("hack"));
}

/// Pedir truco com uma fala que não diz "truco" deixaria o usuário sem saber o que foi pedido.
#[test]
fn a_shout_must_say_the_call_it_makes_even_when_stretched() {
    let text = r#"{"callTruco":["TRUUUCOOO, ladrão!","Toma essa!"],"callSeis":["TRUCO!","SEEEIS, marreco!"]}"#;
    let lines = parse("truco", text).unwrap();
    assert_eq!(lines["callTruco"], vec!["TRUUUCOOO, ladrão!"]);
    assert_eq!(lines["callSeis"], vec!["SEEEIS, marreco!"]);
}

#[test]
fn a_reply_without_any_usable_line_is_unavailable_not_an_empty_table() {
    assert!(parse("truco", "não sei jogar truco").is_none());
    assert!(parse("truco", "{\"mikaAccepts\":[\"\", 3],\"mikaFolds\":[]}").is_none());
    assert!(parse("truco", "{\"mikaAccepts\": [").is_none());
}

#[test]
fn a_runaway_reply_is_capped_per_pool_and_per_line() {
    let long = "a".repeat(MAX_LINE_CHARS + 1);
    let many: Vec<String> = (0..20).map(|i| format!("linha {i}")).collect();
    let lines = parse("jokenpo", &serde_json::json!({ "tie": many, "mikaWins": [long, "curta"] }).to_string()).unwrap();
    assert_eq!(lines["tie"].len(), MAX_LINES);
    assert_eq!(lines["mikaWins"], vec!["curta"]);
}

/// O prompt de cada jogo tem de pedir TODOS os lances que o código espera: chave que falta no `.md`
/// é um lance que a Mika nunca comenta, sem erro nenhum.
#[tokio::test]
async fn every_game_asks_the_model_for_each_of_its_beats_with_the_score() {
    for game in crate::modules::gamer::play_minigame_tool::KNOWN_GAME_IDS {
        let generator = recording(Err("só interessa o prompt"));
        assert!(generate_minigame_lines(&store(), &generator, &request(game, "mineiro")).await.is_none());
        let prompt = generator.prompts.lock().unwrap().remove(0);
        for beat in beats_of(game).unwrap() {
            assert!(prompt.contains(&format!("\"{beat}\":")), "{game} sem {beat}: {prompt}");
        }
        assert!(prompt.contains("user 7, you 3"), "{prompt}");
        assert_eq!(prompt.contains("(mineiro)"), game == "truco", "{prompt}");
        assert!(!prompt.contains("{{"), "{prompt}");
    }
}

#[tokio::test]
async fn an_unknown_game_never_reaches_the_model() {
    let generator = recording(Ok("{}"));
    assert!(generate_minigame_lines(&store(), &generator, &request("xadrez", "")).await.is_none());
    assert!(generator.prompts.lock().unwrap().is_empty());
}
