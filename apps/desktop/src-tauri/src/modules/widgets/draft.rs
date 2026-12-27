//! A message ready to go: the owner reviews it on a card and the button opens WhatsApp or the mail
//! program with it filled in. Nothing is sent from here, the last click is always theirs.

use serde_json::{json, Value};

/// `ShellExecuteW` refuses longer addresses, and it is the shortest limit of the three systems.
const MAX_URL: usize = 2000;
pub(super) const OPEN_EVENT: &str = "openMessage";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Channel {
    WhatsApp,
    Email,
}

impl Channel {
    pub(super) fn parse(name: &str) -> Option<Self> {
        match name {
            "whatsapp" => Some(Self::WhatsApp),
            "email" => Some(Self::Email),
            _ => None,
        }
    }

    pub(super) fn name(self) -> &'static str {
        match self {
            Self::WhatsApp => "whatsapp",
            Self::Email => "email",
        }
    }
}

pub(super) fn data(channel: Channel, to: &str, subject: &str, body: &str) -> Value {
    json!({ "channel": channel.name(), "to": to, "subject": subject, "body": body, "status": "" })
}

/// Where the message opens. `Err` is the translation key of what the owner has to change.
pub(super) fn url(channel: Channel, to: &str, subject: &str, body: &str) -> Result<String, &'static str> {
    let url = match channel {
        // Without a number WhatsApp asks who it is for: a name is not enough to find them from here.
        Channel::WhatsApp => format!("https://wa.me/{}?text={}", phone(to).unwrap_or_default(), encode(body)),
        Channel::Email => format!("mailto:{}?subject={}&body={}", address(to)?, encode(subject), encode(body)),
    };
    if url.len() > MAX_URL {
        return Err("widgets.message.tooLong");
    }
    Ok(url)
}

/// International number, digits only (E.164 without the `+`).
fn phone(to: &str) -> Option<String> {
    if to.chars().any(|c| !(c.is_ascii_digit() || c.is_whitespace() || "+-().".contains(c))) {
        return None;
    }
    let digits: String = to.chars().filter(char::is_ascii_digit).collect();
    (8..=15).contains(&digits.len()).then_some(digits)
}

/// One address, or none (the mail program asks). A name typed there is not an address; anything that
/// could end the address and start another `mailto:` field is encoded away.
fn address(to: &str) -> Result<String, &'static str> {
    let to = to.trim();
    let valid = to.split_once('@').is_some_and(|(user, host)| !user.is_empty() && !host.is_empty() && !host.contains('@'));
    match to.contains('@') {
        true if !valid || to.contains([' ', ',', ';', '<', '>']) => Err("widgets.message.badAddress"),
        true => Ok(encode(to).replace("%40", "@")),
        false => Ok(String::new()),
    }
}

fn encode(text: &str) -> String {
    url::form_urlencoded::byte_serialize(text.as_bytes()).collect::<String>().replace('+', "%20")
}

pub(super) fn components(channel: Channel, t: &dyn Fn(&str) -> String) -> Value {
    let field = |id: &str, label: String| json!({ "id": id, "component": "TextField", "label": label, "value": { "@path": format!("/{id}") } });
    let mut body = field("body", t("widgets.message.body"));
    body["variant"] = json!("longText");
    let name = channel.name();
    let mut rows = vec!["header", "to", "body", "hint", "open", "status"];
    let mut components = vec![
        json!({ "id": "header", "component": "Row", "children": ["icon", "title"], "align": "center" }),
        json!({ "id": "icon", "component": "Icon", "name": if channel == Channel::Email { "mail" } else { "send" } }),
        json!({ "id": "title", "component": "Text", "text": format!("### {}", t(&format!("widgets.message.{name}.title"))) }),
        field("to", t(&format!("widgets.message.{name}.to"))),
        body,
        json!({ "id": "hint", "component": "Text", "variant": "caption", "text": t(&format!("widgets.message.{name}.hint")) }),
        json!({ "id": "openLabel", "component": "Text", "text": t(&format!("widgets.message.{name}.open")) }),
        json!({
            "id": "open", "component": "Button", "variant": "primary", "child": "openLabel",
            "action": { "event": { "name": OPEN_EVENT, "context": {
                "to": { "@path": "/to" }, "subject": { "@path": "/subject" }, "body": { "@path": "/body" },
            } } },
        }),
        json!({ "id": "status", "component": "Text", "variant": "caption", "text": { "@path": "/status" } }),
    ];
    if channel == Channel::Email {
        rows.insert(2, "subject");
        components.push(field("subject", t("widgets.message.subject")));
    }
    components.push(json!({ "id": "content", "component": "Column", "children": rows }));
    components.push(json!({ "id": "root", "component": "Card", "child": "content" }));
    Value::Array(components)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_whatsapp_number_opens_the_chat_and_a_name_lets_the_owner_pick() {
        assert_eq!(url(Channel::WhatsApp, "+55 (11) 90000-0000", "", "Chego às 8 & meia").unwrap(), "https://wa.me/5511900000000?text=Chego%20%C3%A0s%208%20%26%20meia");
        for not_a_number in ["Ana", "", "123", "Ana 11900000000"] {
            assert_eq!(url(Channel::WhatsApp, not_a_number, "", "oi").unwrap(), "https://wa.me/?text=oi");
        }
    }

    #[test]
    fn an_email_carries_the_text_and_never_a_hidden_field() {
        assert_eq!(url(Channel::Email, "ana@example.com", "Oi", "a\nb").unwrap(), "mailto:ana@example.com?subject=Oi&body=a%0Ab");
        assert_eq!(url(Channel::Email, "Ana", "Oi", "x").unwrap(), "mailto:?subject=Oi&body=x");
        // A `?bcc=` in the address would copy someone the card does not show.
        let hidden = url(Channel::Email, "ana@example.com?bcc=eve@example.com", "", "x");
        assert_eq!(hidden, Err("widgets.message.badAddress"));
        let encoded = url(Channel::Email, "ana@example.com?bcc=eve", "", "x").unwrap();
        assert!(!encoded.contains("?bcc"), "{encoded}");
        assert_eq!(url(Channel::Email, "a@example.com, b@example.com", "", "x"), Err("widgets.message.badAddress"));
    }

    #[test]
    fn a_message_the_system_would_cut_is_refused_instead() {
        assert_eq!(url(Channel::WhatsApp, "", "", &"á".repeat(400)), Err("widgets.message.tooLong"));
    }

    /// Both cards go through the same check as the model's: a broken reference would show nothing.
    #[test]
    fn the_cards_are_valid_surfaces() {
        for channel in [Channel::WhatsApp, Channel::Email] {
            let components = components(channel, &|key| key.to_string());
            super::super::compose::check(&components, &data(channel, "", "", "")).unwrap();
        }
    }
}
