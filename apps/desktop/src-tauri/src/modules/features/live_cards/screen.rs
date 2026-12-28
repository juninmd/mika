//! "O que diz essa tela?": the text she read on it, to keep in sight while the owner asks for more.

use serde_json::{json, Value};

use super::draw::{plain, Button, Rows};
use super::Translate;
use crate::modules::widgets::own::{OwnCard, Stays};

/// About a dozen lines: the whole text is in her answer.
const MAX_CHARS: usize = 700;
const SECONDS_ON_SCREEN: u64 = 120;

pub(super) fn card(data: &Value, t: Translate) -> Option<OwnCard> {
    let read = crate::modules::browser::without_untrusted_label(data["text"].as_str()?);
    if read.trim().is_empty() {
        return None;
    }
    let mut text: String = read.chars().take(MAX_CHARS).collect();
    if text.len() < read.len() {
        text.push('…');
    }
    // Each line on its own: Markdown would join them in one paragraph.
    let lines: Vec<String> = text.lines().map(str::trim).filter(|line| !line.is_empty()).map(plain).collect();
    // The text goes along: the turn that read it may be long gone. Still marked as nobody's orders.
    let context = json!({ "text": crate::modules::browser::label_untrusted_content("TELA", &text) });
    let button = |name, key: &str| Button { name, label: t(key), context: context.clone() };
    let components = Rows::titled(&t("widgets.screen.title"))
        .text("read", &lines.join("\n\n"))
        .buttons(&[button("translate", "widgets.screen.translate"), button("summarize", "widgets.screen.summarize")])
        .done();
    Some(OwnCard { id: "screen".into(), components, data: json!({}), stays: Stays::For(SECONDS_ON_SCREEN), presses: Vec::new() })
}
