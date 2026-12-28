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
            if is("gsrsearch", "Old Smith") {
                let page = |id: i64, title: &str| json!({ "pageid": id, "index": id, "title": title, "fullurl": format!("https://jogodeteste.example/wiki/{id}"), "pageimage": "People.png" });
                return json!({ "query": { "pages": [page(1, "Smith's hammer"), page(2, "Old Smith/Gallery"), page(7, "People")] } });
            }
            let known = is("gsrsearch", "Ember Blade");
            let page = json!({ "pageid": 7, "index": 1, "title": "Ember Blade", "fullurl": "https://jogodeteste.example/wiki/Ember_Blade", "pageimage": "Ember_Blade.png" });
            return json!({ "query": { "pages": if known { vec![page] } else { vec![] } } });
        }
        if is("pageid", "1") {
            return json!({ "parse": { "text": "<p>A hammer.</p>" } });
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
async fn the_page_that_writes_the_name_comes_before_the_best_match_that_does_not() {
    let data = data(true, "Jogo de Teste nome", "Old Smith", Want::Answer).await.unwrap();
    assert_eq!((&data["sources"][0]["title"], &data["sources"][1]["title"]), (&json!("People"), &json!("Smith's hammer")), "and the page of pictures says nothing");
    assert_eq!(data["pictures"], json!([]), "the page is about the people, and its picture would pass for the smith");
}

/// The site of the walkthroughs, which has pages of many games.
struct Walkthroughs(TestWeb);

#[async_trait]
impl Web for Walkthroughs {
    async fn search(&self, query: &str) -> Vec<String> {
        self.0.search(query).await
    }

    async fn get(&self, url: &str) -> Option<Vec<u8>> {
        if !url.starts_with("https://strategywiki.org/") {
            return self.0.get(url).await;
        }
        let page = |id: i64, title: &str| json!({ "pageid": id, "index": id, "title": title, "fullurl": format!("https://strategywiki.org/wiki/{id}") });
        let answer = if url.contains("action=parse") {
            json!({ "parse": { "text": "<p>Pull the lever, then run to the lift.</p>" } })
        } else {
            json!({ "query": { "pages": [page(1, "Another Game/The Descent"), page(2, "Jogo de Teste capitulo/\"The Descent\"")] } })
        };
        Some(answer.to_string().into_bytes())
    }
}

#[tokio::test]
async fn a_chapter_is_answered_with_its_walkthrough_and_never_with_the_one_of_another_game() {
    let found = |game: &'static str| async move { research_on(&Walkthroughs(TestWeb { has_maps: false }), game, "The Descent", Want::Answer).await };
    let of_game = found("Jogo de Teste capitulo").await.unwrap();
    assert!(of_game.text().contains("Pull the lever"));
    assert_eq!(of_game.sources, [("Jogo de Teste capitulo/\"The Descent\"".to_string(), "https://strategywiki.org/wiki/2".to_string())]);
    assert!(found("Jogo de Teste capitulo 2").await.is_none_or(|found| !found.has_text()));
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
    assert_eq!(hidden["facts"], json!([{ "label": "Weight", "value": "6.5" }]), "it forgot the list: a number still tells no story");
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

/// A farm that takes no more requests for now.
struct Busy;

#[async_trait]
impl Web for Busy {
    async fn search(&self, _query: &str) -> Vec<String> {
        Vec::new()
    }

    async fn get(&self, _url: &str) -> Option<Vec<u8>> {
        None
    }

    fn was_turned_down(&self) -> bool {
        true
    }
}

#[tokio::test]
async fn a_wiki_that_is_busy_is_not_one_without_the_answer() {
    assert!(research_on(&Busy, "Jogo de Teste ocupado", "Ember Blade", Want::Answer).await.is_none());
    assert_eq!((miss(&Busy), miss(&TestWeb { has_maps: false })), (Miss::Busy, Miss::Nothing));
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
        let data = found.ok().map(|found| (found.text.chars().count(), found.into_data(game, words, None)));
        println!("== {game} / {words} {:?}\n{}", start.elapsed(), data.as_ref().map_or("nothing".into(), |(chars, data)| format!("{chars} chars\n{}", serde_json::to_string_pretty(data).unwrap().chars().take(4200).collect::<String>())));
        assert!(data.is_some(), "{game}");
    }
}

/// Counter-Strike 2, Half-Life 1 and 2, the games these cards are approved with: the wikis are of the series, the
/// corners of the maps have names and the chapters are elsewhere. `cargo test --lib -- --ignored the_reference_games`.
#[tokio::test]
#[ignore = "needs the internet"]
async fn the_reference_games_are_answered_by_the_real_wikis() {
    let dir = std::env::temp_dir().join(format!("mika-guide-reference-{}", std::process::id()));
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    let ask = async |game: &str, words: &str, want: Want| {
        let found = research(&store, game, words, want).await.unwrap_or_else(|miss| panic!("{miss:?} about {words}"));
        println!("{game} / {words}: {:?}", found.sources);
        found.into_data(game, words, None)
    };
    let sources = |data: &Value| data["sources"].to_string();
    let places = |data: &Value| data["map"]["markers"].as_array().map_or(0, Vec::len);

    let rifle = ask("Counter-Strike 2", "AK-47", Want::Answer).await;
    assert!(rifle["facts"].as_array().unwrap().contains(&json!({ "label": "Price", "value": "$2700" })), "not the price of the older games: {rifle}");
    assert!(rifle["map"].is_null(), "a rifle is nowhere in particular");
    let mirage = ask("Counter-Strike 2", "Mirage", Want::Map).await;
    assert!(mirage["map"]["title"] == "Mirage" && places(&mirage) > 24, "{mirage}");
    let palace = ask("Counter-Strike 2", "Palace Mirage", Want::Map).await;
    assert!((1..6).contains(&places(&palace)) && palace["map"]["markers"].to_string().contains("Palace"), "{palace}");
    assert!(sources(&ask("Counter-Strike 2", "Smoke Grenade", Want::Answer).await).contains("Smoke Grenade"));

    let gun = ask("Half-Life 2", "Gravity Gun", Want::Answer).await;
    assert!(sources(&gun).contains("Zero Point Energy Field Manipulator") && gun["pictures"][0].is_object(), "the page has its other name");
    assert!(sources(&ask("Half-Life 2", "Ravenholm", Want::Answer).await).contains("strategywiki.org"), "the way through it");
    assert_eq!(ask("Half-Life 2", "Lambda Locator", Want::Answer).await["sources"][0]["title"], "Half-Life 2 Achievements");
    let achievement = research(&store, "Half-Life 2", "Lambda Locator", Want::Answer).await.unwrap();
    assert!(achievement.text().contains("Find all lambda caches"), "the line that answers survives the cut");
    assert!(places(&ask("Half-Life 2", "Antlion Guard", Want::Answer).await) > 0);

    assert!(sources(&ask("Half-Life 1", "Gonarch", Want::Answer).await).contains("Half-Life/Gonarch's Lair"));
    let pit = ask("Half-Life", "Blast Pit", Want::Answer).await;
    assert_eq!(pit["sources"][0]["title"], "Half-Life/Blast Pit");
    assert!(pit["pictures"].to_string().contains("explosive containers"), "of the chapter, not of the story of the game: {}", pit["pictures"]);
}
