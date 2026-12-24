//! "Agora não" / "Boa hora": what the user told her about the timing of each kind of line she starts
//! on her own. One level per topic in `character.topicTiming`: every "agora não" doubles that
//! topic's cooldown (up to 16x), every "boa hora" walks one step back, down to half of the normal
//! wait. The other topics keep their pace, unlike the proactiveness slider, which moves them all.
//! The levels are written by the speech bubble's buttons and can be cleared in Mika › Character.

use crate::config::store::ConfigStore;

const SETTING: &str = "character.topicTiming";
/// Mirrored in `lib/topic-timing.ts` (`MIN_LEVEL`/`MAX_LEVEL`).
const MIN_LEVEL: i64 = -1;
const MAX_LEVEL: i64 = 4;

/// The group a candidate key belongs to — the same ids the renderer labels (`TOPICS` in
/// `lib/topic-timing.ts`). Coarser than the cooldown key: "not now" about one game is about games.
pub fn topic_of(key: &str) -> &'static str {
    match key.split(':').next().unwrap_or_default() {
        "game" | "game-absence" | "game-sustained" => "game",
        "window" | "screen-observation" => "screen",
        "system" | "hardware" => "system",
        "person" => "people",
        _ => "chat",
    }
}

/// How much longer (or shorter) than normal to wait before this topic again.
pub fn cooldown_scale(store: &ConfigStore, key: &str) -> f64 {
    let level = store.get(SETTING).and_then(|levels| levels.get(topic_of(key))?.as_i64()).unwrap_or(0);
    2f64.powi(level.clamp(MIN_LEVEL, MAX_LEVEL) as i32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_topic_has_its_own_pace_and_a_bad_value_cannot_mute_her_forever() {
        let dir = std::env::temp_dir().join(format!("mika-topic-timing-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let store = ConfigStore::open(&dir, crate::config::schemas::registry()).unwrap();
        assert_eq!(cooldown_scale(&store, "idle"), 1.0);
        store.set("character.topicTiming", serde_json::json!({ "screen": 2, "game": -1, "chat": 99 })).unwrap();
        assert_eq!(cooldown_scale(&store, "window:change"), 4.0);
        assert_eq!(cooldown_scale(&store, "screen-observation"), 4.0);
        assert_eq!(cooldown_scale(&store, "game:Hollow Knight"), 0.5);
        assert_eq!(cooldown_scale(&store, "bedtime"), 16.0);
        assert_eq!(cooldown_scale(&store, "system:battery"), 1.0);
        let _ = std::fs::remove_dir_all(&dir);
    }

    /// The renderer writes these ids and levels; a topic only one side knows is a button that does nothing.
    #[test]
    fn topics_and_levels_match_the_renderer() {
        let renderer = include_str!("../../../../../src/renderer/src/lib/topic-timing.ts");
        assert!(renderer.contains("export const TOPICS = ['chat', 'game', 'screen', 'system', 'people'] as const"));
        assert!(renderer.contains(&format!("const MIN_LEVEL = {MIN_LEVEL}\n")) && renderer.contains(&format!("const MAX_LEVEL = {MAX_LEVEL}\n")));
    }
}
