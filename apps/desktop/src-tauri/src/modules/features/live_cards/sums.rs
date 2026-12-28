//! "Quanto é 15% de 349?": the answer, big.

use serde_json::{json, Value};

use super::draw::{number, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

const SECONDS_ON_SCREEN: u64 = 20;
/// The parser of the tool gives up to 12; a card is for reading at a glance.
const MAX_DECIMALS: usize = 4;

pub(super) fn calculation(data: &Value, _t: Translate) -> Option<OwnCard> {
    let result = data["result"].as_f64()?;
    let expression = data["expression"].as_str()?.replace('*', "×").replace('/', "÷");
    Some(card(&expression, written(result), None))
}

pub(super) fn conversion(data: &Value, _t: Translate) -> Option<OwnCard> {
    let (value, result) = (data["value"].as_f64()?, data["result"].as_f64()?);
    Some(card(&format!("{value} {}", data["from"].as_str()?), written(result), data["to"].as_str()))
}

/// "349 dólares em reais": at the rate of the source, which is on the card too.
pub(super) fn currency(data: &Value, t: Translate) -> Option<OwnCard> {
    let one = &data["converted"];
    let (amount, from, to) = (one["amount"].as_f64()?, one["from"].as_str()?, one["to"].as_str()?);
    let call = |text: String| json!({ "@call": "formatString", "args": { "value": text } });
    let rate = format!("1 {from} = ${{formatNumber(value:{}, decimals:{})}} {to} · {}", one["rate"].as_f64()?, one["rateDecimals"].as_u64()?, data["source"].as_str()?);
    let result = json!({ "@call": "formatCurrency", "args": { "value": one["result"], "currency": to, "decimals": 2 } });
    let stat = json!({ "component": "Stat", "label": call(format!("${{formatNumber(value:{amount}, decimals:{})}} {from}", if amount.fract() == 0.0 { 0 } else { 2 })), "value": result, "hint": call(rate) });
    let components = Rows::default().row("result", stat).caption("when", &t("widgets.sum.rate")).done();
    Some(OwnCard { id: "sum".into(), components, data: json!({}), stays: Stays::For(2 * SECONDS_ON_SCREEN), presses: Vec::new() })
}

fn card(label: &str, value: Value, hint: Option<&str>) -> OwnCard {
    let stat = json!({ "component": "Stat", "label": label, "value": value, "hint": hint.unwrap_or_default() });
    OwnCard { id: "sum".into(), components: Rows::default().row("result", stat).done(), data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() }
}

/// Too big or too small to be read as a plain number stays as the tool wrote it.
fn written(result: f64) -> Value {
    let rounded = format!("{result:.MAX_DECIMALS$}");
    let decimals = rounded.trim_end_matches('0').rsplit('.').next().map_or(0, str::len);
    let readable = result == 0.0 || (0.001..1e15).contains(&result.abs());
    if readable { number(result, decimals) } else { json!(crate::modules::features::calculator::format_number(result)) }
}
