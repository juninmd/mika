use super::*;

fn anime(id: u64, title: &str, next: Option<u32>, sequel: Option<u64>) -> Anime {
    let next = next.map(|episode| json!({ "airingAt": 1_806_840_000, "episode": episode }));
    let sequels: Vec<Value> = sequel.iter().map(|id| json!({ "relationType": "SEQUEL", "node": { "id": id } })).collect();
    serde_json::from_value(json!({ "id": id, "title": { "romaji": title, "english": null }, "nextAiringEpisode": next, "relations": { "edges": sequels } })).unwrap()
}

#[test]
fn the_next_episode_is_of_the_season_that_is_on() {
    let chosen = |found: Vec<Anime>| feed::choose(found, "frieren").unwrap().anime.title.text().to_string();
    let seasons = vec![anime(1, "Frieren", None, Some(2)), anime(3, "Frieren 3", Some(2), None), anime(2, "Frieren 2", None, Some(3))];
    assert_eq!(chosen(seasons), "Frieren 3");
    assert_eq!(chosen(vec![anime(1, "Monster", None, None), anime(2, "Monster Musume", Some(1), None)]), "Monster", "another anime with the word in its name is not a season of it");
    assert_eq!(chosen(vec![anime(1, "A", None, Some(2)), anime(2, "B", None, Some(1))]), "A", "two that point to each other end");
    assert!(feed::choose(Vec::new(), "x").is_none());
}

#[test]
fn a_season_announced_without_a_date_is_told_beside_the_one_that_is_over() {
    let mut coming = anime(2, "Frieren 2", None, None);
    coming.status = Some("NOT_YET_RELEASED".into());
    let found = feed::choose(vec![anime(1, "Frieren", None, Some(2)), coming], "frieren").unwrap();
    assert_eq!((found.anime.title.text(), found.announced.as_deref()), ("Frieren", Some("Frieren 2")));
}

#[test]
fn an_anime_with_another_name_is_not_passed_off_as_the_one_asked() {
    let found = || vec![anime(1, "Onigiri", None, None), anime(2, "Demon Slayer: Kimetsu no Yaiba", None, None)];
    let chosen = |asked: &str| feed::choose(found(), asked).map(|one| (one.anime.title.text().to_string(), one.is_the_asked)).unwrap();
    assert_eq!(chosen("demon slayer"), ("Demon Slayer: Kimetsu no Yaiba".into(), true), "not the first of the search");
    assert_eq!(chosen("naruto"), ("Onigiri".into(), false));
}

#[test]
fn of_a_full_day_the_best_known_stay_in_the_order_they_air() {
    let airing = |title: &str, at: i64, popularity: u32| -> Airing {
        serde_json::from_value(json!({ "episode": 1, "airingAt": at, "media": { "title": { "romaji": title }, "popularity": popularity } })).unwrap()
    };
    let kept = feed::best_known(vec![airing("late", 30, 900), airing("unknown", 10, 1), airing("early", 20, 500)], 2);
    assert_eq!(kept.iter().map(Airing::title).collect::<Vec<_>>(), ["early", "late"]);
}

#[test]
fn a_day_goes_from_midnight_to_midnight_of_the_owner() {
    let brt = chrono::FixedOffset::west_opt(3 * 3600).unwrap();
    let now = brt.with_ymd_and_hms(2026, 12, 31, 23, 30, 0).unwrap();
    let (from, to) = bounds(&now, 1).unwrap();
    assert_eq!((from.to_rfc3339(), to.to_rfc3339()), ("2027-01-01T00:00:00-03:00".into(), "2027-01-02T00:00:00-03:00".into()));
}

#[test]
fn where_to_watch_leaves_out_the_official_accounts() {
    let mut one = anime(1, "X", Some(3), None);
    one.external_links = serde_json::from_value(json!([
        { "site": "Twitter", "url": "https://x.com/a", "type": "SOCIAL" },
        { "site": "Crunchyroll", "url": "https://www.crunchyroll.com/x", "type": "STREAMING" },
        { "site": "Sem endereço", "url": null, "type": "STREAMING" },
    ]))
    .unwrap();
    let data = facts(&one);
    assert_eq!(data["watch"], json!([{ "title": "Crunchyroll", "url": "https://www.crunchyroll.com/x" }]));
    assert_eq!(data["next"]["epochMs"], 1_806_840_000_000_i64);
}

/// Against the real source, which the CI does not touch: `cargo test --lib the_real_anilist -- --ignored`.
#[tokio::test]
#[ignore = "needs the internet"]
async fn the_real_anilist_answers() {
    let store = Arc::new(ConfigStore::open(&std::env::temp_dir().join(format!("mika-anime-{}", std::process::id())), crate::config::schemas::registry()).unwrap());
    store.set("browser.enabled", json!(true)).unwrap();
    let tool = AnimeTool(store);
    let one = tool.call(json!({ "action": "about", "title": "one piece" })).await.unwrap();
    assert!(one["data"]["cover"].as_str().is_some_and(|cover| cover.starts_with("mika-picture:")), "{one}");
    let day = tool.call(json!({ "action": "schedule", "day": 1 })).await.unwrap();
    assert!(day["data"]["episodes"].as_array().is_some_and(|list| !list.is_empty()), "{day}");
    println!("{one:#}\n{day:#}");
}
