//! Games of every kind against their real wikis, which each have their own way to write a page:
//! `cargo test --lib -- --ignored varied_games --nocapture`. A wiki in a hurry refuses requests, so one or two may
//! fail for the day.

use futures::stream::{self, StreamExt};

use super::*;

/// The game, the page and what its table of facts has to tell.
const ASKED: [(&str, &str, &str); 16] = [
    ("Minecraft", "Trial Chambers", "Biomes"),
    ("Stardew Valley", "Prismatic Shard", "Sell Price"),
    ("Valorant", "Vandal", "Credits"),
    ("Subnautica", "Cyclops", "Health"),
    ("Valheim", "Bonemass", "Main biome"),
    ("Old School RuneScape", "Fire cape", "Released"),
    ("Baldur's Gate 3", "Karlach", "Full Name"),
    ("Monster Hunter Wilds", "Arkveld", "English Title"),
    ("Sid Meier's Civilization VI", "Campus", "Unlocked by"),
    ("Euro Truck Simulator 2", "Scania", "Country"),
    ("Age of Empires II", "Mangonel", "Age"),
    ("League of Legends", "Ahri", "HP"),
    ("Warframe", "Excalibur", "1st Ability"),
    ("Factorio", "Nuclear reactor", "Stack size"),
    ("Pokémon Emerald", "Feebas", ""),
    ("The Legend of Zelda: Tears of the Kingdom", "Master Sword", ""),
];
const MAY_BE_BUSY: usize = 2;

#[tokio::test]
#[ignore = "needs the internet"]
async fn varied_games_are_answered_by_their_wikis() {
    let dir = std::env::temp_dir().join(format!("mika-guide-varied-{}", std::process::id()));
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    let store = &store;
    let answers = stream::iter(ASKED).map(|(game, words, fact)| async move {
        let found = research(store, game, words, Want::Answer).await.map(|found| found.into_data(game, words, None));
        let is_right = found.as_ref().is_ok_and(|data| fact.is_empty() || data["facts"].as_array().is_some_and(|facts| facts.iter().any(|one| one["label"] == fact)));
        println!("{} {game} / {words}: {}", if is_right { "ok" } else { "XX" }, found.map_or_else(|miss| format!("{miss:?}"), |data| format!("{} {}", data["sources"][0], data["facts"])));
        is_right
    });
    let wrong = answers.buffer_unordered(4).filter(|is_right| std::future::ready(!is_right)).count().await;
    assert!(wrong <= MAY_BE_BUSY, "{wrong} games without the right answer");
}
