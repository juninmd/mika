use std::collections::HashMap;

use super::*;
use async_trait::async_trait;

/// A wiki in the shape the real ones answer, with a game that does not exist.
struct TestWeb {
    has_maps: bool,
}

const HOST: &str = "https://jogodeteste.example/api.php";

fn png() -> Vec<u8> {
    let mut bytes = std::io::Cursor::new(Vec::new());
    image::RgbImage::new(200, 100).write_to(&mut bytes, image::ImageFormat::Png).unwrap();
    bytes.into_inner()
}

impl TestWeb {
    fn api(&self, asked: &HashMap<String, String>) -> Value {
        let is = |name: &str, value: &str| asked.get(name).is_some_and(|found| found == value);
        if is("meta", "siteinfo") {
            let maps = if self.has_maps { json!({ "2900": { "id": 2900, "canonical": "Map" } }) } else { json!({}) };
            return json!({ "query": { "general": { "sitename": "Jogo de Teste Wiki" }, "namespaces": maps } });
        }
        if is("generator", "search") {
            let known = is("gsrsearch", "Ember Blade");
            let page = json!({ "pageid": 7, "index": 1, "title": "Ember Blade", "fullurl": "https://jogodeteste.example/wiki/Ember_Blade", "pageimage": "Ember_Blade.png" });
            return json!({ "query": { "pages": if known { vec![page] } else { vec![] } } });
        }
        if is("action", "parse") {
            return json!({ "parse": { "text": "<aside class=\"portable-infobox\"><div class=\"pi-data\"><h3 class=\"pi-data-label\">Weight</h3><div class=\"pi-data-value\">6.5</div></div></aside><p>A sword.</p><h2>Location</h2><p>Dropped by the Old Smith at the Ruined Chapel.</p>" } });
        }
        if is("generator", "allpages") {
            let map = json!({ "mapImage": "Land.png", "mapBounds": [[0, 0], [200, 100]], "origin": "top-left", "markers": [{ "position": [50, 25], "popup": { "title": "Ruined Chapel" } }, { "position": [10, 10], "popup": { "title": "Far Tower" } }] });
            return json!({ "query": { "pages": [{ "title": "Map:Land", "fullurl": "https://jogodeteste.example/wiki/Map:Land", "revisions": [{ "slots": { "main": { "content": map.to_string() } } }] }] } });
        }
        if is("prop", "imageinfo") {
            let files = asked["titles"].split('|').map(|title| json!({ "title": title, "imageinfo": [{ "url": "https://img.example/a.png" }] }));
            return json!({ "query": { "pages": files.collect::<Vec<_>>() } });
        }
        if is("srnamespace", "6") {
            return json!({ "query": { "search": [{ "title": "File:Ember Blade map.png" }, { "title": "File:Other place map.png" }] } });
        }
        Value::Null
    }
}

#[async_trait]
impl Web for TestWeb {
    async fn search(&self, _query: &str) -> Vec<String> {
        vec!["https://en.wikipedia.org/wiki/Jogo".into(), "https://jogodeteste.example/wiki/Main".into()]
    }

    async fn get(&self, url: &str) -> Option<Vec<u8>> {
        if url == "https://img.example/a.png" {
            return Some(png());
        }
        let query = url.strip_prefix(HOST)?;
        let asked = url::Url::parse(&format!("{HOST}{query}")).ok()?.query_pairs().into_owned().collect();
        Some(self.api(&asked).to_string().into_bytes())
    }
}

/// Each with its own name: the wikis of a game are remembered.
async fn data(has_maps: bool, game: &str, words: &str, want: Want) -> Option<Value> {
    Some(research_on(&TestWeb { has_maps }, game, words, want).await?.into_data(game, words, None))
}

#[tokio::test]
async fn an_item_comes_with_its_facts_its_picture_and_the_place_its_page_names() {
    let data = data(true, "Jogo de Teste", "Ember Blade", Want::Answer).await.unwrap();
        assert_eq!(data["sources"][0]["title"], "Ember Blade");
    assert!(data["pictures"][0]["url"].as_str().unwrap().starts_with("mika-picture:"), "never an address of the internet");
    assert_eq!(data["map"]["placesOfThePage"], json!(true), "the item is not on the map, the chapel is");
    let markers = data["map"]["markers"].as_array().unwrap();
    assert_eq!((markers.len(), &markers[0]["title"], &markers[0]["x"], &markers[0]["y"]), (1, &json!("Ruined Chapel"), &json!(25.0), &json!(25.0)));
    assert!(browser::has_untrusted_label(data["origin"].as_str().unwrap()));
}

#[tokio::test]
async fn a_nudge_carries_nothing_that_could_be_the_answer() {
    let data = data(true, "Jogo de Teste pista", "Ember Blade", Want::Nudge).await.unwrap();
    assert_eq!((&data["facts"], &data["pictures"], &data["map"]), (&json!([]), &json!([]), &Value::Null));
    assert_eq!(data["mapHidden"], json!(true), "it can say there is one");
}

fn wrote(labels: Value, found: bool) -> String {
    json!({ "found": found, "answer": "Cai do ferreiro.", "labels": labels }).to_string()
}

#[tokio::test]
async fn without_spoilers_only_what_the_model_let_through_is_shown() {
    let found = || async { research_on(&TestWeb { has_maps: true }, "Jogo de Teste segredo", "Ember Blade", Want::Answer).await.unwrap() };
    let safe = found().await.into_answer("Jogo", "Ember Blade", &wrote(json!({ "Weight": "Peso" }), true), "solution", false).unwrap();
    assert_eq!(safe["facts"], json!([{ "label": "Peso", "value": "6.5" }]));
    assert_eq!(safe["pictures"][0]["caption"], "Ember Blade", "not what the wiki wrote under it");
    assert_eq!(safe["sources"].as_array().unwrap().len(), 2, "the map is a page of its own");
    let hidden = found().await.into_answer("Jogo", "Ember Blade", &wrote(json!({}), true), "solution", false).unwrap();
    assert_eq!(hidden["facts"], json!([]));
    assert_eq!(found().await.into_answer("Jogo", "Ember Blade", &wrote(json!({}), false), "solution", true), None, "the page is about something else");
}

/// Its image server never answers.
struct SlowPictures(TestWeb);

#[async_trait]
impl Web for SlowPictures {
    async fn search(&self, query: &str) -> Vec<String> {
        self.0.search(query).await
    }

    async fn get(&self, url: &str) -> Option<Vec<u8>> {
        if url.starts_with("https://img.") {
            std::future::pending::<()>().await;
        }
        self.0.get(url).await
    }
}

#[tokio::test(start_paused = true)]
async fn pictures_that_never_come_do_not_cost_the_answer() {
    let found = research_on(&SlowPictures(TestWeb { has_maps: true }), "Jogo de Teste lento", "Ember Blade", Want::Answer).await.unwrap();
    assert!(found.has_text() && found.map.is_none() && found.pictures.is_empty());
}

#[tokio::test]
async fn without_an_interactive_map_the_picture_of_one_serves() {
    let data = data(false, "Jogo de Teste sem mapa", "Ember Blade", Want::Map).await.unwrap();
    assert_eq!(data["map"], Value::Null);
    assert_eq!(data["pictures"].as_array().unwrap().len(), 1, "the other map is of another place");
    assert_eq!(data["pictures"][0]["caption"], "Ember Blade map");
}

#[tokio::test]
async fn what_no_wiki_knows_is_not_made_up() {
    assert_eq!(data(false, "Jogo de Teste vazio", "Nada disso", Want::Answer).await, None);
}

/// The real wikis: `cargo test --lib -- --ignored the_real_wikis --nocapture`.
#[tokio::test]
#[ignore = "needs the internet"]
async fn the_real_wikis_answer() {
    let dir = std::env::temp_dir().join(format!("mika-guide-live-{}", std::process::id()));
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    for (game, words, want) in [
        ("Elden Ring", "Rivers of Blood", Want::Answer),
        ("Elden Ring", "Church of Elleh", Want::Map),
        ("Hollow Knight", "Mantis Claw", Want::Answer),
        ("Terraria", "Terra Blade", Want::Answer),
        ("Stardew Valley", "Ancient Fruit", Want::Answer),
        ("The Witcher 3: Wild Hunt", "White Orchard", Want::Map),
        ("Minecraft", "Ancient City", Want::Pictures),
    ] {
        let start = std::time::Instant::now();
        let found = research(&store, game, words, want).await;
        let data = found.map(|found| (found.text.chars().count(), found.into_data(game, words, None)));
        println!("== {game} / {words} {:?}\n{}", start.elapsed(), data.as_ref().map_or("nothing".into(), |(chars, data)| format!("{chars} chars\n{}", serde_json::to_string_pretty(data).unwrap().chars().take(4200).collect::<String>())));
        assert!(data.is_some(), "{game}");
    }
}
