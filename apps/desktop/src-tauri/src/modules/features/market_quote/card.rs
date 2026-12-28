//! The quotes as an A2UI surface. Numbers and dates go raw, with the formatting functions of the basic
//! catalog around them, so the window writes them the way the owner's language does.

use chrono::{DateTime, Local};
use serde_json::{json, Value};

use super::feed::Quote;

const SOURCE: &str = "Yahoo Finance";
const PER_ROW: usize = 2;

pub(super) fn components(quotes: &[Quote], title: &str, t: &dyn Fn(&str) -> String) -> Value {
    let mut rows = Vec::new();
    let mut components = Vec::new();
    if !title.is_empty() {
        rows.push("title".to_string());
        components.push(json!({ "id": "title", "component": "Text", "text": format!("### {title}") }));
    }
    for (index, quote) in quotes.iter().enumerate() {
        components.push(stat(index, quote, t));
    }
    let ids: Vec<String> = (0..quotes.len()).map(stat_id).collect();
    for (index, pair) in ids.chunks(PER_ROW).enumerate() {
        rows.push(format!("row{index}"));
        components.push(json!({ "id": format!("row{index}"), "component": "Row", "children": pair }));
    }
    if let [quote] = quotes {
        // One point is a dot, not a line.
        if quote.history.len() > 1 {
            rows.push("month".into());
            components.push(json!({ "id": "month", "component": "Chart", "kind": "line", "label": t("quote.lastMonth"), "points": points(quote) }));
        }
    }
    rows.push("when".into());
    components.push(json!({ "id": "when", "component": "Text", "variant": "caption", "text": when(quotes, t) }));
    components.push(json!({ "id": "root", "component": "Column", "children": rows }));
    Value::Array(components)
}

fn stat_id(index: usize) -> String {
    format!("quote{index}")
}

fn stat(index: usize, quote: &Quote, t: &dyn Fn(&str) -> String) -> Value {
    let mut stat = json!({ "id": stat_id(index), "component": "Stat", "label": quote.name, "value": price(quote), "weight": 1 });
    if let Some(change) = quote.change_percent {
        // The sign says it too: color alone would not reach everyone.
        let sign = if change < 0.0 { "-" } else { "+" };
        let amount = format!("{sign}${{formatNumber(value:{:.2}, decimals:2)}}%", change.abs());
        stat["hint"] = call("formatString", json!({ "value": t("quote.change").replace("{{change}}", &amount) }));
        stat["tone"] = json!(if change < 0.0 { "danger" } else { "ok" });
    }
    stat
}

fn price(quote: &Quote) -> Value {
    let args = json!({ "value": quote.price, "decimals": quote.decimals });
    match &quote.currency {
        Some(currency) => {
            let mut args = args;
            args["currency"] = json!(currency);
            call("formatCurrency", args)
        }
        None => call("formatNumber", args),
    }
}

fn points(quote: &Quote) -> Value {
    quote.history.iter().map(|close| json!({ "label": close.day, "value": close.price })).collect()
}

/// The oldest price speaks for the card: a closed market next to an open one must not look current.
fn when(quotes: &[Quote], t: &dyn Fn(&str) -> String) -> Value {
    let at = quotes.iter().filter_map(|quote| DateTime::from_timestamp(quote.at, 0)).min().unwrap_or_default();
    // `formatDate` writes the clock of the offset it is given, and writes nothing for a bare number.
    let date = format!("${{formatDate(value:'{}', format:'{}')}}", at.with_timezone(&Local).to_rfc3339(), t("quote.dateFormat"));
    call("formatString", json!({ "value": t("quote.asOf").replace("{{date}}", &date).replace("{{source}}", SOURCE) }))
}

fn call(name: &str, args: Value) -> Value {
    json!({ "@call": name, "args": args })
}
