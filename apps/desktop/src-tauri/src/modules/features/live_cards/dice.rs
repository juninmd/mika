//! "Rola 2d20": the total, big, each die, and a click to roll again without asking her.

use serde_json::{json, Value};

use super::draw::{Button, Rows};
use super::Translate;
use crate::modules::tools::{registry, ToolOrigin};
use crate::modules::widgets::own::{self, OwnCard, Press, Stays};

const SECONDS_ON_SCREEN: u64 = 60;
/// More do not fit in the line; the total is what counts.
const DICE_SHOWN: usize = 8;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    rolled(data, t("widgets.dice.again"), t("widgets.dice.dropped"))
}

fn rolled(data: &Value, again: String, dropped: String) -> Option<OwnCard> {
    let notation = data["notation"].as_str()?.to_string();
    let list = |key: &str| data[key].as_array().into_iter().flatten().filter_map(Value::as_u64).map(|one| one.to_string()).collect::<Vec<_>>();
    let mut rows = Rows::default().row("total", json!({ "component": "Stat", "label": notation, "value": data["total"].as_i64()?.to_string() }));
    let (kept, out) = (list("kept"), list("dropped"));
    if kept.len() + out.len() > 1 && kept.len() <= DICE_SHOWN {
        rows = rows.beside("dice", kept.iter().map(|one| json!({ "component": "Badge", "text": one, "tone": "ok" })).collect());
    }
    if !out.is_empty() && out.len() <= DICE_SHOWN {
        rows = rows.caption("dropped", &dropped.replace("{{dice}}", &out.join(", ")));
    }
    let components = rows.buttons(&[Button::new("again", again.clone())]).done();
    let roll = Press::act(move || roll(notation.clone(), again.clone(), dropped.clone()));
    Some(OwnCard { id: "dice".into(), components, data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: vec![("again", roll)] })
}

/// A new roll, never the seed of the old one: the same number again would not be a roll.
async fn roll(notation: String, again: String, dropped: String) -> Result<(), String> {
    let answer = registry().execute_as(ToolOrigin::User, "dice", json!({ "action": "roll", "notation": notation })).await?;
    own::show(rolled(&answer["data"], again, dropped).ok_or("the dice gave no total")?)
}
