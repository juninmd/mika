use super::*;
use serde_json::json;

fn store_with(pairs: &[(&str, &str)]) -> (ConfigStore, std::path::PathBuf) {
    let dir = std::env::temp_dir().join(format!("mika-self-image-{}", uuid::Uuid::new_v4()));
    std::fs::create_dir_all(&dir).unwrap();
    let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
    for (path, value) in pairs {
        store.set(path, json!(value)).unwrap();
    }
    (store, dir)
}

/// A skin added to the app without its look here would leave her blind to herself while wearing it.
#[test]
fn every_skin_the_app_ships_has_its_look_described() {
    let looks = include_str!("../../../../../src/renderer/src/components/avatar/vrm-look.ts");
    let sprites = include_str!("../../../../../src/renderer/src/components/live2d/model-path.ts");
    let vrm = looks.split_once("export const VRM_LOOKS").unwrap().1.split_once("export const VRM_OUTFITS").unwrap().0;
    let sprite = sprites.split_once("export const SPRITE_MODELS").unwrap().1.split_once("export const AVATAR_MODELS").unwrap().0;
    let ids = regex::Regex::new(r"\bid: '([^']+)'").unwrap();
    let mut shipped: Vec<&str> = [vrm, sprite].iter().flat_map(|s| ids.captures_iter(s)).map(|c| c.get(1).unwrap().as_str()).collect();
    let text = skins_text();
    let mut described: Vec<&str> = parse_skins(&text).iter().map(|skin| skin.id).collect();
    shipped.sort_unstable();
    described.sort_unstable();
    assert!(shipped.len() >= 7, "{shipped:?}");
    assert_eq!(described, shipped);
}

#[test]
fn the_current_look_follows_the_saved_skin() {
    for (path, expected) in [
        ("vrm/mika/mika.vrm", "\"Mika Aurora\""),
        ("vrm/mika/mika-suave.vrm", "\"Mika Suave\""),
        ("vrm/mika/mika-suave.vrm#look=haikara", "\"Suave Haikara\""),
        ("vrm/mika/mika-mel.vrm", "\"Mika Mel\""),
        ("vrm/mika/haru.vrm", "\"Mika Mel\""),
        ("vrm/mika/mika.vrm#look=haru", "\"Mika Mel\""),
        ("vrm/mika/mika-mel.vrm#look=maid", "\"Maid\""),
        ("sprite/mika-pixel.webp", "\"Pixel Mika\""),
        ("live2d/shizuku/shizuku.model3.json", "(\"shizuku\")"),
    ] {
        let (store, dir) = store_with(&[("character.modelPath", path)]);
        let look = current_look(&store);
        let _ = std::fs::remove_dir_all(dir);
        assert!(look.contains(expected), "{path}: {look}");
    }
}

#[test]
fn she_answers_to_her_name_and_skins_but_not_to_other_characters() {
    let (store, dir) = store_with(&[("character.name", "Luna")]);
    for hers in ["Luna", " luna ", "Luna (VTuber)", "Mika Aurora", "Suave Haikara"] {
        assert!(is_self(&store, hers), "{hers}");
    }
    for other in ["Mika", "Misono Mika", "Hatsune Miku", "Maid", "Luna Lovegood", ""] {
        assert!(!is_self(&store, other), "{other}");
    }
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn the_note_names_her_skin_and_places_her_window_only_when_it_is_in_the_image() {
    let (store, dir) = store_with(&[("character.modelPath", "vrm/mika/mika-suave.vrm#look=haikara")]);
    let placed = recognition_note(&store, Some((0, [700, 400, 1000, 1000])));
    let elsewhere = recognition_note(&store, None);
    let _ = std::fs::remove_dir_all(dir);
    assert!(placed.contains("You are wearing: \"Suave Haikara\""), "{placed}");
    assert!(placed.contains("[700, 400, 1000, 1000]"), "{placed}");
    assert!(placed.contains("\"Mika Mel\""), "her other skins are her too: {placed}");
    assert!(!elsewhere.contains("your window covers") && !elsewhere.contains("{{"), "{elsewhere}");
}
