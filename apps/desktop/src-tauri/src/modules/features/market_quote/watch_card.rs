//! The card of the followed quotes: the ones of `card.rs`, plus the limits and a button that stops each.

use serde_json::json;

use super::card;
use super::feed::Quote;
use super::watch::{Crossed, Followed, MAX_WATCHES};
use crate::modules::widgets::own::{OwnCard, Press, Stays};

pub(super) const ID: &str = "quotes";
const STOPS: [&str; MAX_WATCHES] = ["stop0", "stop1", "stop2", "stop3", "stop4"];

fn name(one: &Followed) -> &str {
    if one.watch.title.is_empty() { &one.quote.name } else { &one.watch.title }
}

pub(super) fn draw(followed: &[Followed], t: &dyn Fn(&str) -> String) -> OwnCard {
    let alone = followed.len() == 1;
    let title = if alone { name(&followed[0]).to_string() } else { t("widgets.quote.several") };
    let quotes: Vec<Quote> = followed.iter().map(|one| Quote { name: if alone { one.quote.name.clone() } else { name(one).into() }, ..one.quote.clone() }).collect();
    let mut components = card::components(&quotes, &title, t);
    let mut rows = Vec::new();
    let mut parts = Vec::new();
    let mut presses = Vec::new();
    for (index, one) in followed.iter().enumerate() {
        if let Some(text) = crossed_text(one, t) {
            rows.push(json!({ "id": format!("crossed{index}"), "component": "Callout", "tone": "warn", "text": text }));
        }
        let limits = limits_text(one, t);
        if !limits.is_empty() {
            let text = if alone { limits } else { format!("{}: {limits}", name(one)) };
            rows.push(json!({ "id": format!("limits{index}"), "component": "Text", "variant": "caption", "text": text }));
        }
    }
    for (one, stop) in followed.iter().zip(STOPS) {
        let label = if alone { t("widgets.quote.stop") } else { t("widgets.quote.stopOne").replace("{{name}}", name(one)) };
        let label_id = format!("{stop}_label");
        rows.push(json!({ "id": stop, "component": "Button", "child": label_id, "action": { "event": { "name": stop, "userMessage": label, "context": {} } } }));
        parts.push(json!({ "id": label_id, "component": "Text", "text": label }));
        presses.push((stop, Press::Run { tool: "market_quote", args: json!({ "follow": "stop", "symbols": [one.quote.symbol] }) }));
    }
    let root = components.as_array_mut().into_iter().flatten().find(|component| component["id"] == "root");
    if let Some(children) = root.and_then(|root| root["children"].as_array_mut()) {
        children.extend(rows.iter().map(|component| component["id"].clone()));
    }
    components.as_array_mut().into_iter().for_each(|list| list.extend(rows.drain(..).chain(parts.drain(..))));
    OwnCard { id: ID.into(), components, data: json!({}), stays: Stays::UntilClosed, presses }
}

fn limits_text(one: &Followed, t: &dyn Fn(&str) -> String) -> String {
    let limits = [(one.watch.above, "widgets.quote.above"), (one.watch.below, "widgets.quote.below")];
    let texts: Vec<String> = limits.into_iter().filter_map(|(limit, key)| Some(t(key).replace("{{price}}", &price(limit?, &one.quote, t)))).collect();
    texts.join(" · ")
}

pub(super) fn crossed_text(one: &Followed, t: &dyn Fn(&str) -> String) -> Option<String> {
    let (key, limit) = match one.crossed? {
        Crossed::Above(limit) => ("widgets.quote.crossedAbove", limit),
        Crossed::Below(limit) => ("widgets.quote.crossedBelow", limit),
    };
    Some(t(key).replace("{{name}}", name(one)).replace("{{price}}", &price(limit, &one.quote, t)))
}

/// Also goes in a notification, which has no formatting functions: the separator comes from the language file.
fn price(value: f64, quote: &Quote, t: &dyn Fn(&str) -> String) -> String {
    // As the owner said it: "5,5" is 5,50, and "0,1834" keeps its digits.
    let written = format!("{value:.*}", usize::from(quote.decimals.max(2)));
    let cents = written.find('.').map_or(written.len(), |point| point + 3);
    let zeros = written[cents..].chars().rev().take_while(|digit| *digit == '0').count();
    let number = written[..written.len() - zeros].replace('.', &t("widgets.quote.decimalPoint"));
    quote.currency.as_ref().map_or(number.clone(), |currency| format!("{currency} {number}"))
}

#[cfg(test)]
pub(super) mod tests {
    use super::super::watch::Watch;
    use super::*;
    use crate::modules::widgets::own;

    pub(in super::super) fn quote(symbol: &str, price: f64) -> Quote {
        Quote { symbol: symbol.into(), name: "USD/BRL".into(), price, currency: Some("BRL".into()), decimals: 4, is_share: false, change_percent: None, at: 0, history: Vec::new() }
    }

    fn dollar() -> Followed {
        let watch = Watch { symbol: "USDBRL=X".into(), title: "Dólar".into(), above: None, below: Some(5.4) };
        Followed { watch, quote: quote("USDBRL=X", 5.71), crossed: Some(Crossed::Above(5.7)) }
    }

    fn pt(key: &str) -> String {
        crate::modules::settings::t(key, "pt-BR")
    }

    fn text(card: &OwnCard, id: &str) -> String {
        let found = card.components.as_array().unwrap().iter().find(|one| one["id"] == id);
        found.map(|one| one["text"].as_str().unwrap().to_string()).unwrap_or_default()
    }

    #[test]
    fn the_card_says_which_limit_was_passed_and_which_one_is_left() {
        let card = draw(&[dollar()], &pt);
        own::checked(&card).unwrap();
        assert!(text(&card, "crossed0").contains("Dólar") && text(&card, "crossed0").contains("BRL 5,70 "), "{}", text(&card, "crossed0"));
        assert!(text(&card, "limits0").contains("5,40") && !text(&card, "limits0").contains("5,70"));
    }

    /// The desktop holds three cards: one for each quote would leave no room for a reminder.
    #[test]
    fn all_of_them_share_a_card_and_each_has_its_own_button() {
        let euro = Followed { watch: Watch { symbol: "EURBRL=X".into(), title: String::new(), above: None, below: None }, quote: Quote { name: "EUR/BRL".into(), ..quote("EURBRL=X", 6.1) }, crossed: None };
        let card = draw(&[dollar(), euro], &pt);
        own::checked(&card).unwrap();
        assert!(text(&card, "limits0").starts_with("Dólar: "));
        assert!(text(&card, "stop1_label").contains("EUR/BRL"));
        assert_eq!(card.presses[1], ("stop1", Press::Run { tool: "market_quote", args: json!({ "follow": "stop", "symbols": ["EURBRL=X"] }) }));
    }
}
