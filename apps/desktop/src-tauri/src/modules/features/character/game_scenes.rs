//! `action=enter_game` of the `avatar` tool: the game the user named becomes one of the scenes the
//! renderer plays (`GAME_ACTIONS` in `avatar-types.ts`; `check:expression-parity` keeps both lists equal).
//! The tool takes the name as free text: a hundred ids in the schema would travel with every request.

use std::sync::atomic::AtomicU64;
use std::sync::Arc;

use serde_json::{json, Value};

use super::expression_action::run_expression;
use crate::events::EventBus;
use crate::modules::features::person_catalog::people_memory::relations::fold;

/// Longer than any of the scenes: her face goes back to neutral only after she left the game.
const SCENE_MS: f64 = 10_000.0;

/// Shorter spellings ("mu", "ml", "gta") count only as the whole name, never inside a sentence.
const MIN_INSIDE: usize = 4;

/// Scene id and how else players call it, already folded. The id without `game-` is a spelling too.
const GAMES: &[(&str, &[&str])] = &[
    ("game-counter-strike", &["cs", "cs 2", "cs2", "cs go", "csgo", "cs 1 6", "counter"]),
    ("game-valorant", &[]),
    ("game-call-of-duty", &["cod", "warzone", "black ops", "modern warfare"]),
    ("game-crossfire", &[]),
    ("game-overwatch", &[]),
    ("game-halo", &[]),
    ("game-doom", &[]),
    ("game-battlefield", &[]),
    ("game-fortnite", &["fortinite"]),
    ("game-free-fire", &["ff", "freefire"]),
    ("game-pubg", &["battlegrounds"]),
    ("game-apex-legends", &["apex"]),
    ("game-half-life", &["half life 2", "hl2"]),
    ("game-team-fortress-2", &["tf2", "team fortress"]),
    ("game-rainbow-six", &["r6", "rainbow six siege"]),
    ("game-payday-2", &["payday"]),
    ("game-gta-san-andreas", &["san andreas", "gta sa", "grand theft auto san andreas"]),
    ("game-gta-v", &["gta", "gta 5", "gta5", "gta online", "grand theft auto"]),
    ("game-gta-vi", &["gta 6", "gta6"]),
    ("game-red-dead-redemption-2", &["red dead", "red dead redemption", "rdr2", "rdr 2"]),
    ("game-cyberpunk-2077", &["cyberpunk"]),
    ("game-assassins-creed", &[]),
    ("game-hogwarts-legacy", &["hogwarts", "harry potter"]),
    ("game-the-last-of-us", &["last of us", "tlou"]),
    ("game-skyrim", &["the elder scrolls", "elder scrolls"]),
    ("game-the-witcher-3", &["the witcher", "witcher"]),
    ("game-elden-ring", &["dark souls"]),
    ("game-final-fantasy-vii", &["final fantasy", "ff7", "final fantasy 7"]),
    ("game-diablo", &[]),
    ("game-fallout-4", &["fallout"]),
    ("game-monster-hunter", &[]),
    ("game-genshin-impact", &["genshin"]),
    ("game-world-of-warcraft", &["wow", "warcraft"]),
    ("game-ragnarok-online", &["ragnarok"]),
    ("game-tibia", &[]),
    ("game-runescape", &[]),
    ("game-lineage", &[]),
    ("game-maplestory", &[]),
    ("game-dungeon-fighter", &["dnf", "dungeon fighter online"]),
    ("game-mu-online", &["mu"]),
    ("game-league-of-legends", &["lol", "league"]),
    ("game-dota-2", &["dota", "dota2"]),
    ("game-mobile-legends", &["ml", "mlbb"]),
    ("game-honor-of-kings", &["hok"]),
    ("game-starcraft", &[]),
    ("game-age-of-empires", &["aoe"]),
    ("game-civilization", &["civ"]),
    ("game-clash-of-clans", &["coc", "clash royale"]),
    ("game-minecraft", &[]),
    ("game-roblox", &[]),
    ("game-terraria", &[]),
    ("game-the-sims", &["sims", "the sims 4"]),
    ("game-stardew-valley", &["stardew"]),
    ("game-animal-crossing", &["animal crossing new horizons"]),
    ("game-rust", &[]),
    ("game-palworld", &[]),
    ("game-super-mario", &["mario", "super mario bros"]),
    ("game-sonic", &["sonic the hedgehog"]),
    ("game-donkey-kong", &[]),
    ("game-crash-bandicoot", &["crash"]),
    ("game-mega-man", &["megaman"]),
    ("game-hollow-knight", &[]),
    ("game-human-fall-flat", &[]),
    ("game-fall-guys", &[]),
    ("game-the-legend-of-zelda", &["zelda", "legend of zelda"]),
    ("game-god-of-war", &[]),
    ("game-tomb-raider", &["lara croft"]),
    ("game-resident-evil", &[]),
    ("game-black-myth-wukong", &["black myth", "wukong"]),
    ("game-portal", &[]),
    ("game-pokemon", &["pokemon go"]),
    ("game-phasmophobia", &[]),
    ("game-street-fighter", &["sf6"]),
    ("game-mortal-kombat", &["mk"]),
    ("game-tekken", &[]),
    ("game-super-smash-bros", &["smash bros", "super smash", "smash"]),
    ("game-the-king-of-fighters", &["kof", "king of fighters"]),
    ("game-dragon-ball", &["dragon ball z", "dbz"]),
    ("game-marvel-rivals", &[]),
    ("game-brawl-stars", &[]),
    ("game-ea-sports-fc", &["fifa", "ea fc", "fc 26"]),
    ("game-pes", &["pro evolution soccer", "winning eleven", "efootball"]),
    ("game-nba-2k", &["nba"]),
    ("game-rocket-league", &[]),
    ("game-mario-kart", &["mario kart 8"]),
    ("game-gran-turismo", &[]),
    ("game-need-for-speed", &["nfs"]),
    ("game-wii-sports", &["wii"]),
    ("game-tetris", &[]),
    ("game-pac-man", &["pacman"]),
    ("game-space-invaders", &["invaders"]),
    ("game-snake", &["cobrinha", "jogo da cobrinha"]),
    ("game-solitaire", &["paciencia"]),
    ("game-bomberman", &[]),
    ("game-duck-hunt", &[]),
    ("game-guitar-hero", &[]),
    ("game-candy-crush", &[]),
    ("game-angry-birds", &[]),
    ("game-subway-surfers", &[]),
    ("game-among-us", &["amongus"]),
];

fn own_name(id: &str) -> String {
    id.trim_start_matches("game-").replace('-', " ")
}

fn spellings(entry: &(&'static str, &[&str])) -> Vec<String> {
    std::iter::once(own_name(entry.0)).chain(entry.1.iter().map(|alias| alias.to_string())).collect()
}

/// The exact name first; otherwise the longest one said inside the text ("the new Zelda game").
fn scene_for(name: &str) -> Option<&'static str> {
    let wanted = fold(name);
    if let Some((id, _)) = GAMES.iter().find(|entry| spellings(entry).contains(&wanted)) {
        return Some(id);
    }
    let padded = format!(" {wanted} ");
    GAMES
        .iter()
        .flat_map(|entry| spellings(entry).into_iter().map(move |spelling| (entry.0, spelling)))
        .filter(|(_, spelling)| spelling.len() >= MIN_INSIDE && padded.contains(&format!(" {spelling} ")))
        .max_by_key(|(_, spelling)| spelling.len())
        .map(|(id, _)| id)
}

pub fn run_enter_game(bus: &'static EventBus, generation: &Arc<AtomicU64>, name: &str) -> Value {
    if let Some(scene) = scene_for(name) {
        return run_expression(bus, generation, scene, SCENE_MS);
    }
    let known = GAMES.iter().map(|(id, _)| own_name(id)).collect::<Vec<_>>().join(", ");
    json!({
        "success": false,
        "error": format!("No scene for \"{name}\". She can enter: {known}."),
        "errorCode": "invalid_args",
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::events::EventKey;

    #[test]
    fn a_game_is_found_the_way_players_say_it() {
        for (said, scene) in [
            ("GTA San Andreas", "game-gta-san-andreas"),
            ("gta", "game-gta-v"),
            ("GTA 6", "game-gta-vi"),
            ("Counter-Strike 2", "game-counter-strike"),
            ("CS", "game-counter-strike"),
            ("Pokémon", "game-pokemon"),
            ("Pac-Man", "game-pac-man"),
            ("LoL", "game-league-of-legends"),
            ("o novo Zelda", "game-the-legend-of-zelda"),
            ("Mario Kart 8 Deluxe", "game-mario-kart"),
            ("jogo da cobrinha", "game-snake"),
        ] {
            assert_eq!(scene_for(said), Some(scene), "{said}");
        }
    }

    /// Two letters inside a sentence are not a game, and a guess would show the wrong one.
    #[test]
    fn what_is_not_on_the_list_is_nothing() {
        for said in ["", "xadrez", "um jogo de cs qualquer", "counterfeit"] {
            assert_eq!(scene_for(said), None, "{said}");
        }
    }

    #[tokio::test]
    async fn entering_puts_the_scene_on_stage_and_an_unknown_game_names_the_ones_she_has() {
        let bus: &'static EventBus = Box::leak(Box::new(EventBus::new()));
        let mut sub = bus.subscribe();
        let generation = Arc::new(AtomicU64::new(0));

        assert_eq!(run_enter_game(bus, &generation, "xadrez")["errorCode"], json!("invalid_args"));
        assert_eq!(run_enter_game(bus, &generation, "Counter-Strike")["success"], json!(true));

        let first = sub.recv().await.expect("the scene was not published");
        assert_eq!(first.key, EventKey::Expression);
        assert_eq!(first.payload, json!({ "expression": "game-counter-strike" }), "the unknown game published something");
    }
}
