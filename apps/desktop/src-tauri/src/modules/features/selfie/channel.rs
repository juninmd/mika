//! `mika:selfie`: the main window hands in the photo it was asked for, and the owner's windows look at one.

use async_trait::async_trait;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::AppHandle;

use super::{album, studio, ALBUM_DIR};
use crate::native::NativeModule;
use crate::protocol::InvokeContext;
use crate::shell_actions::is_owner_surface;

const CH_SELFIE: &str = "mika:selfie";
const CHANNELS: &[&str] = &[CH_SELFIE];
const MAX_PHOTO: usize = 12_000_000;
const MAX_ERROR: usize = 500;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "op", rename_all = "kebab-case", deny_unknown_fields)]
enum Op {
    Deliver { id: String, photo: String },
    Fail { id: String, error: String },
    Look { address: String },
}

fn parse(payload: Value) -> Result<Op, String> {
    match serde_json::from_value(payload).map_err(|error| format!("{CH_SELFIE}: {error}"))? {
        Op::Deliver { photo, .. } if photo.len() > MAX_PHOTO => Err(format!("{CH_SELFIE}: photo too large")),
        Op::Fail { id, error } => Ok(Op::Fail { id, error: error.chars().take(MAX_ERROR).collect() }),
        op => Ok(op),
    }
}

pub(super) struct SelfieModule;

#[async_trait]
impl NativeModule for SelfieModule {
    fn name(&self) -> &'static str {
        "selfie"
    }

    fn channels(&self) -> &'static [&'static str] {
        CHANNELS
    }

    async fn invoke(&self, app: &AppHandle, ctx: &InvokeContext, channel: &str, payload: Value) -> Result<Value, String> {
        if !is_owner_surface(ctx.window_type) {
            return Err(format!("{channel} refused for {:?}", ctx.window_type));
        }
        Ok(match parse(payload)? {
            Op::Deliver { id, photo } => json!({ "ok": studio::deliver(&id, Ok(photo)) }),
            Op::Fail { id, error } => json!({ "ok": studio::deliver(&id, Err(error)) }),
            Op::Look { address } => {
                let album = crate::state::app_data_dir(app).map_err(|error| error.to_string())?.join(ALBUM_DIR);
                let photo = tokio::task::spawn_blocking(move || album::data_url(&album, &address)).await.map_err(|error| error.to_string())?;
                json!({ "photo": photo })
            }
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_names_are_the_ones_of_the_typescript_contract() {
        let contract = include_str!("../../../../../../../packages/sdk/src/contracts/desktop-ipc-channels.ts");
        for name in [CH_SELFIE, studio::REQUEST_EVENT] {
            assert!(contract.contains(&format!("'{name}'")), "{name} is not in desktop-ipc-channels.ts");
        }
    }

    #[test]
    fn only_known_operations_with_sane_values_get_through() {
        assert_eq!(parse(json!({ "op": "look", "address": "a" })), Ok(Op::Look { address: "a".into() }));
        for payload in [
            Value::Null,
            json!({ "op": "look" }),
            json!({ "op": "look", "address": "a", "extra": 1 }),
            json!({ "op": "erase", "address": "a" }),
            json!({ "op": "deliver", "id": "a" }),
            json!({ "op": "deliver", "id": "a", "photo": "x".repeat(MAX_PHOTO + 1) }),
        ] {
            assert!(parse(payload.clone()).is_err(), "{}", payload.to_string().chars().take(80).collect::<String>());
        }
        let Ok(Op::Fail { error, .. }) = parse(json!({ "op": "fail", "id": "a", "error": "é".repeat(MAX_ERROR + 9) })) else { panic!("a long error is cut, not refused") };
        assert_eq!(error.chars().count(), MAX_ERROR);
    }
}
