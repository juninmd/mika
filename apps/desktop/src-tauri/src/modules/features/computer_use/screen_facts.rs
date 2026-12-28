//! What a click by position would hit. The model only gives x and y; the window knows that there is a
//! "Comprar" button there (`tools/risk.rs` tells it from an ordinary card).

use std::time::Duration;

use serde_json::Value;

use super::{pointer::coerce_i32, ui_automation};
use crate::modules::tools::untrusted_lock_risk::Screen;

/// A heavy page takes long to list, and the user is waiting for the click.
const READ_TIMEOUT: Duration = Duration::from_millis(1500);

/// Nothing for other tools, and nothing when the window does not answer in time.
pub(crate) async fn screen_facts(tool: &str, args: &Value) -> Screen {
    if tool != "computer" || cfg!(test) {
        return Screen::default();
    }
    let point = coerce_i32(args.get("x")).zip(coerce_i32(args.get("y")));
    let read = tokio::task::spawn_blocking(move || ui_automation::under_point(point));
    match tokio::time::timeout(READ_TIMEOUT, read).await {
        Ok(Ok(screen)) => screen,
        _ => Screen::default(),
    }
}
