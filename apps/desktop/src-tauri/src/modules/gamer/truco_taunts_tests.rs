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
    let dir = std::env::temp_dir().join(format!("mika-truco-taunts-{}-{:?}", std::process::id(), std::thread::current().id()));
    ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap()
}

#[test]
fn reads_the_three_line_pools_even_inside_a_code_fence() {
    let text = "```json\n{\"taunts\":[\" Vai com medo? \"],\"winTaunts\":[\"Essa foi minha!\"],\"loseTaunts\":[\"Sorte de principiante.\"]}\n```";
    let taunts = parse_taunts(text).expect("objeto válido");
    assert_eq!(taunts.taunts, vec!["Vai com medo?"]);
    assert_eq!(taunts.win_taunts, vec!["Essa foi minha!"]);
    assert_eq!(taunts.lose_taunts, vec!["Sorte de principiante."]);
}

#[test]
fn a_reply_without_any_usable_line_is_unavailable_not_an_empty_table() {
    assert!(parse_taunts("não sei jogar truco").is_none());
    assert!(parse_taunts("{\"taunts\":[\"\", 3],\"winTaunts\":[]}").is_none());
    assert!(parse_taunts("{\"taunts\": [").is_none());
}

#[test]
fn a_runaway_reply_is_capped_per_pool_and_per_line() {
    let long = "a".repeat(MAX_LINE_CHARS + 1);
    let many: Vec<String> = (0..20).map(|i| format!("linha {i}")).collect();
    let text = serde_json::json!({ "taunts": many, "winTaunts": [long, "curta"] }).to_string();
    let taunts = parse_taunts(&text).unwrap();
    assert_eq!(taunts.taunts.len(), MAX_LINES);
    assert_eq!(taunts.win_taunts, vec!["curta"]);
}

#[tokio::test]
async fn the_model_is_asked_for_the_chosen_variant_and_its_lines_come_back() {
    let generator = recording(Ok("{\"taunts\":[\"Truco, ladrão!\"]}"));
    let taunts = generate_truco_taunts(&store(), &generator, "mineiro").await.expect("falas do modelo");
    assert_eq!(taunts.taunts, vec!["Truco, ladrão!"]);
    let prompt = generator.prompts.lock().unwrap().remove(0);
    assert!(prompt.contains("truco (mineiro)"), "{prompt}");
}

#[tokio::test]
async fn a_failed_generation_leaves_the_table_without_taunts() {
    let generator = recording(Err("ollama fora do ar"));
    assert!(generate_truco_taunts(&store(), &generator, "paulista").await.is_none());
}
