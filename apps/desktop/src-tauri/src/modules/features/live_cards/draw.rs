//! The few shapes every card here is made of.

use serde_json::{json, Value};

/// A card being put together: `rows` one below the other.
#[derive(Default)]
pub(super) struct Rows {
    order: Vec<String>,
    components: Vec<Value>,
}

impl Rows {
    pub(super) fn titled(title: &str) -> Self {
        Self::default().text("title", &format!("### {}", plain(title)))
    }

    pub(super) fn text(self, id: &str, text: &str) -> Self {
        self.row(id, json!({ "component": "Text", "text": text }))
    }

    /// `text`: words, or what the window works out in the language of the owner.
    pub(super) fn caption<T: serde::Serialize + ?Sized>(self, id: &str, text: &T) -> Self {
        self.row(id, json!({ "component": "Text", "variant": "caption", "text": text }))
    }

    pub(super) fn row(mut self, id: &str, mut component: Value) -> Self {
        component["id"] = json!(id);
        self.order.push(id.into());
        self.components.push(component);
        self
    }

    /// In one line, sharing its width.
    pub(super) fn beside(mut self, id: &str, components: Vec<Value>) -> Self {
        let ids: Vec<String> = (0..components.len()).map(|index| format!("{id}{index}")).collect();
        self.components.extend(ids.iter().zip(components).map(|(id, mut component)| {
            component["id"] = json!(id);
            component
        }));
        self.row(id, json!({ "component": "Row", "children": ids }))
    }

    /// Rows of their own inside the card. Their ids share the card's: no two may be the same.
    pub(super) fn group(mut self, id: &str, inside: Rows) -> Self {
        self.components.extend(inside.components);
        self.row(id, json!({ "component": "Column", "children": inside.order }))
    }

    pub(super) fn tabs(mut self, id: &str, tabs: Vec<(String, Rows)>) -> Self {
        let heads: Vec<Value> = tabs.iter().enumerate().map(|(index, (title, _))| json!({ "title": title, "child": format!("{id}{index}") })).collect();
        for (index, (_, inside)) in tabs.into_iter().enumerate() {
            self.components.extend(inside.components);
            self.components.push(json!({ "id": format!("{id}{index}"), "component": "Column", "children": inside.order }));
        }
        self.row(id, json!({ "component": "Tabs", "tabs": heads }))
    }

    /// Side by side at the end of the card, the first one as the main one.
    pub(super) fn buttons(mut self, buttons: &[Button]) -> Self {
        let ids: Vec<&str> = buttons.iter().map(|button| button.name).collect();
        for (index, button) in buttons.iter().enumerate() {
            let label = format!("{}_label", button.name);
            let event = json!({ "name": button.name, "userMessage": button.label, "context": button.context });
            let variant = if index == 0 { "primary" } else { "default" };
            self.components.push(json!({ "id": button.name, "component": "Button", "variant": variant, "child": label, "action": { "event": event } }));
            self.components.push(json!({ "id": label, "component": "Text", "text": button.label }));
        }
        if ids.is_empty() {
            return self;
        }
        self.row("buttons", json!({ "component": "Row", "children": ids }))
    }

    pub(super) fn done(mut self) -> Value {
        self.components.push(json!({ "id": "root", "component": "Column", "children": self.order }));
        Value::Array(self.components)
    }
}

pub(super) struct Button {
    pub(super) name: &'static str,
    pub(super) label: String,
    /// Goes along when the click is an answer to Mika.
    pub(super) context: Value,
}

impl Button {
    pub(super) fn new(name: &'static str, label: String) -> Self {
        Self { name, label, context: json!({}) }
    }
}

/// Names from outside (a game, a process, what the owner asked) in a text the card reads as Markdown.
pub(super) fn plain(text: &str) -> String {
    text.chars().filter(|c| !c.is_control()).flat_map(|c| ['\\'].into_iter().filter(move |_| "*_`#[]<>\\".contains(c)).chain([c])).collect()
}

/// A number the way the language of the owner writes it.
pub(super) fn number(value: f64, decimals: usize) -> Value {
    json!({ "@call": "formatNumber", "args": { "value": value, "decimals": decimals } })
}

/// The day and the hour, the way the language of the owner writes them.
pub(super) fn moment(at: &chrono::DateTime<chrono::Local>) -> Value {
    json!({ "@call": "formatDate", "args": { "value": at.to_rfc3339(), "format": "EEEE, d MMM, HH:mm" } })
}
