//! What the model calls. The places, poses and moods are drawn by the renderer
//! (`components/selfie/selfie-scenes.ts`, `selfie-poses.ts`); a test here keeps the names the same.

use std::path::PathBuf;
use std::sync::Arc;

use async_trait::async_trait;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::{album, studio, ALBUM_DIR};
use crate::config::store::ConfigStore;
use crate::modules::features::character::feature::{master_disabled_response, master_enabled};
use crate::modules::tools::{registry, ToolDefinition, ToolHandler};

const SCENES: [&str; 15] = [
    "gamer-room", "library", "kitchen", "rainy-window", "cafe", "arcade", "party", "beach", "cherry-park", "snow-mountain", "campfire",
    "space", "city-night", "concert", "fireworks",
];
const POSES: [&str; 8] = ["close-up", "cheek", "cheer", "peace", "kiss", "wave", "thumbs-up", "shy"];
const MOODS: [&str; 6] = ["happy", "excited", "calm", "smug", "surprised", "sad"];

/// The model only sees the first 90 characters until it loads the tool.
const DESCRIPTION: &str = "Send the user a photo (selfie, picture) of yourself, Mika, in the outfit you wear now. For a picture of anybody or anything else, use web. The photo appears in the chat with your reply. Use it when the user asks for a photo of you or what you look like somewhere, and now and then, unasked, to share a moment the conversation is about; never twice in a row unasked. Pick the `scene` closest to the conversation. This is the only way to send a photo: never say you sent one without calling it.";
const NOTE: &str = "The user now sees this photo of you with your reply. Say one short natural line about it, without describing the pose or writing a link.";

fn definition() -> ToolDefinition {
    ToolDefinition {
        name: "selfie".into(),
        description: Some(DESCRIPTION.into()),
        input_schema: json!({
            "type": "object",
            "properties": {
                "scene": { "type": "string", "enum": SCENES, "description": "Where you are in the photo." },
                "pose": { "type": "string", "enum": POSES },
                "mood": { "type": "string", "enum": MOODS },
            },
            "required": ["scene"],
        }),
        plugin_id: "mika.character".into(),
        requires_window: true,
    }
}

#[derive(Debug, PartialEq)]
struct Order {
    scene: &'static str,
    pose: &'static str,
    mood: &'static str,
}

fn known(names: &[&'static str], given: &Value) -> Option<&'static str> {
    let given = given.as_str()?.trim().to_lowercase().replace([' ', '_'], "-");
    names.iter().copied().find(|name| *name == given)
}

/// Only the place has to be right: a pose that does not exist is not worth losing the photo.
fn order(args: &Value) -> Result<Order, String> {
    let scene = known(&SCENES, &args["scene"]).ok_or_else(|| format!("`scene` must be one of: {}.", SCENES.join(", ")))?;
    Ok(Order { scene, pose: known(&POSES, &args["pose"]).unwrap_or(POSES[0]), mood: known(&MOODS, &args["mood"]).unwrap_or(MOODS[0]) })
}

struct SelfieHandler {
    app: AppHandle,
    store: Arc<ConfigStore>,
    album: PathBuf,
}

#[async_trait]
impl ToolHandler for SelfieHandler {
    async fn call(&self, args: Value) -> Result<Value, String> {
        if !master_enabled(&self.store) {
            return Ok(master_disabled_response());
        }
        let Order { scene, pose, mood } = match order(&args) {
            Ok(order) => order,
            Err(error) => return Ok(json!({ "success": false, "error": error, "errorCode": "invalid_args" })),
        };
        let album = self.album.clone();
        let kept = match studio::shoot(&self.app, scene, pose, mood).await {
            Ok(photo) => tokio::task::spawn_blocking(move || album::keep(&album, &photo)).await.map_err(|error| error.to_string())?,
            Err(error) => Err(error),
        };
        Ok(match kept {
            Ok(photo) => json!({ "success": true, "data": { "photo": photo, "scene": scene, "pose": pose, "mood": mood, "note": NOTE } }),
            Err(error) => {
                log::warn!("selfie: no photo: {error}");
                json!({ "success": false, "error": format!("No photo was sent: {error}."), "errorCode": "internal" })
            }
        })
    }
}

pub(crate) fn register(app: &AppHandle, store: Arc<ConfigStore>) -> Result<(), String> {
    let album = crate::state::app_data_dir(app).map_err(|error| error.to_string())?.join(ALBUM_DIR);
    registry().register(definition(), Arc::new(SelfieHandler { app: app.clone(), store, album }));
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_first_words_say_when_to_load_it() {
        assert_eq!(definition().name, "selfie");
        let start: String = DESCRIPTION.chars().take(90).collect();
        for word in ["photo", "selfie", "picture", "yourself"] {
            assert!(start.contains(word), "{word}: {start}");
        }
    }

    #[test]
    fn a_wrong_place_is_answered_with_the_ones_there_are_and_a_wrong_pose_costs_nothing() {
        assert!(order(&json!({ "scene": "moon" })).unwrap_err().contains("space"));
        assert!(order(&json!({})).is_err());
        assert_eq!(order(&json!({ "scene": "City Night", "pose": "backflip" })), Ok(Order { scene: "city-night", pose: "close-up", mood: "happy" }));
    }

    /// The keys of the records in the renderer: a name only one side knows is a photo that fails.
    #[test]
    fn the_renderer_knows_every_place_pose_and_mood() {
        fn keys(source: &str) -> Vec<String> {
            let key = regex::Regex::new(r"(?m)^  '?([a-z-]+)'?: \{").unwrap();
            key.captures_iter(source).map(|found| found[1].to_string()).collect()
        }
        fn sorted<T: ToString>(names: &[T]) -> Vec<String> {
            let mut names: Vec<String> = names.iter().map(ToString::to_string).collect();
            names.sort();
            names
        }
        let scenes = [
            include_str!("../../../../../src/renderer/src/components/selfie/scenes-indoors.ts"),
            include_str!("../../../../../src/renderer/src/components/selfie/scenes-outings.ts"),
            include_str!("../../../../../src/renderer/src/components/selfie/scenes-outdoors.ts"),
            include_str!("../../../../../src/renderer/src/components/selfie/scenes-night.ts"),
        ];
        assert_eq!(sorted(&keys(&scenes.concat())), sorted(&SCENES));
        let poses = include_str!("../../../../../src/renderer/src/components/selfie/selfie-poses.ts");
        assert_eq!(sorted(&keys(poses)), sorted(&[POSES.as_slice(), MOODS.as_slice()].concat()));
    }
}
