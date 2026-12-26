//! What Mika looks like, so she knows herself on the screen she watches. The vision model saw the
//! avatar as one more character and the people catalog kept a card about her. The looks live in
//! `prompts/character/skins.md`, one line per skin, keyed by the ids of `vrm-look.ts`/`model-path.ts`.

use std::collections::HashMap;

use crate::config::store::ConfigStore;
use crate::modules::chat::load_prompt_no_handle;
use crate::modules::features::person_catalog::same_name;

const DEFAULT_NAME: &str = "Mika";
/// Box of her window in the image it appears in: `(image index, [x0, y0, x1, y1])`, 0-1000.
pub(crate) type WindowBox = (usize, [u32; 4]);

fn config_text(store: &ConfigStore, path: &str) -> String {
    store.get(path).and_then(|v| v.as_str().map(|s| s.trim().to_string())).unwrap_or_default()
}

pub(crate) fn character_name(store: &ConfigStore) -> String {
    Some(config_text(store, "character.name")).filter(|name| !name.is_empty()).unwrap_or_else(|| DEFAULT_NAME.to_string())
}

/// `- <id> — "<name>": <look>` of the skins file.
struct Skin<'a> {
    id: &'a str,
    name: &'a str,
    line: &'a str,
}

fn parse_skins(text: &str) -> Vec<Skin<'_>> {
    text.lines()
        .filter_map(|line| {
            let (id, rest) = line.trim().strip_prefix("- ")?.split_once(" — ")?;
            let name = rest.strip_prefix('"')?.split_once('"')?.0;
            Some(Skin { id: id.trim(), name, line: rest })
        })
        .collect()
}

fn skins_text() -> String {
    load_prompt_no_handle("character", "skins", &HashMap::new()).unwrap_or_else(|error| {
        log::warn!("self image: the skin looks did not load: {error}");
        String::new()
    })
}

/// Skin in use, mirroring `parseVrmModelPath` (`vrm-look.ts`). `None`: a model the user imported.
fn skin_id(model_name: &str, model_path: &str) -> Option<String> {
    let (file, fragment) = model_path.split_once('#').unwrap_or((model_path, ""));
    let look = fragment.split('&').find_map(|pair| pair.strip_prefix("look="));
    let base = match file {
        "" if matches!(model_name, "" | "default") => "original",
        "vrm/mika/mika.vrm" if look == Some("haru") => return Some("mel".into()),
        "vrm/mika/mika.vrm" => "original",
        "vrm/mika/mika-suave.vrm" => "suave",
        "vrm/mika/mika-mel.vrm" | "vrm/mika/haru.vrm" => "mel",
        _ => return file.strip_prefix("sprite/mika-")?.split_once('.').map(|(style, _)| format!("sprite-{style}")),
    };
    Some(look.filter(|id| *id != "haru").unwrap_or(base).to_string())
}

fn imported_look(model_path: &str) -> String {
    let file = model_path.rsplit('/').next().unwrap_or_default();
    let model = file.split_once('.').map_or(file, |(stem, _)| stem);
    format!("a custom model the user imported (\"{model}\"), so your look is whatever is drawn in your window.")
}

/// The skin she wears now, in words.
pub(crate) fn current_look(store: &ConfigStore) -> String {
    let path = config_text(store, "character.modelPath");
    let text = skins_text();
    let id = skin_id(&config_text(store, "character.modelName"), &path);
    match id.and_then(|id| parse_skins(&text).into_iter().find(|skin| skin.id == id).map(|skin| skin.line.to_string())) {
        Some(look) => look,
        None => imported_look(&path),
    }
}

/// Every skin the app ships, by name.
pub(crate) fn skin_names() -> String {
    parse_skins(&skins_text()).iter().map(|skin| skin.name).collect::<Vec<_>>().join(", ")
}

/// `name` is hers: the configured one or that of a skin, with or without a "(VTuber)" after it.
pub(crate) fn is_self(store: &ConfigStore, name: &str) -> bool {
    let bare = name.split('(').next().unwrap_or(name);
    if same_name(bare, &character_name(store)) {
        return true;
    }
    // Skin names that carry no "Mika" ("Maid") are common words, not her.
    parse_skins(&skins_text()).iter().any(|skin| skin.name.contains(' ') && same_name(bare, skin.name))
}

fn where_line(window: Option<WindowBox>) -> String {
    let Some((image, [x0, y0, x1, y1])) = window else { return String::new() };
    format!(
        "In image {image} (0 is the first) your window covers [{x0}, {y0}, {x1}, {y1}] (x_min, y_min, x_max, y_max, 0-1000 of its width and height). It is mostly transparent: your avatar is drawn in it, and what shows through is the user's screen."
    )
}

/// Goes before a vision prompt. Empty when the prompt file is missing: reading the screen still works.
pub(crate) fn recognition_note(store: &ConfigStore, window: Option<WindowBox>) -> String {
    let text = skins_text();
    let skins = parse_skins(&text).iter().map(|skin| format!("- {}", skin.line)).collect::<Vec<_>>().join("\n");
    let vars = HashMap::from([
        ("name".to_string(), character_name(store)),
        ("where".to_string(), where_line(window)),
        ("avatarLook".to_string(), current_look(store)),
        ("skins".to_string(), skins),
    ]);
    load_prompt_no_handle("character", "self-recognition", &vars).unwrap_or_else(|error| {
        log::warn!("self image: the recognition note did not load: {error}");
        String::new()
    })
}

#[cfg(test)]
#[path = "self_image_tests.rs"]
mod tests;
