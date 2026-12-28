//! The judge of the automatic and yolo permission modes: how dangerous is this one call? Used only when
//! the call alone does not tell (`tools/risk.rs`), so money and erasing never depend on it.
//!
//! It reads the call and the user's own words, never the page or screen Mika was reading. The arguments
//! may still carry text written by someone else, so the prompt treats them as data, and any reply other
//! than one clear level means asking the user.

use std::sync::Arc;
use std::time::Duration;

use async_trait::async_trait;
use serde_json::json;

use super::action_summary::{for_the_model, shorten};
use super::tools::prompts;
use super::turn;
use crate::config::store::ConfigStore;
use crate::modules::tools::risk::{Risk, RiskFacts, RiskJudge};

/// The user is waiting for the action: past this, asking is faster.
const TIMEOUT: Duration = Duration::from_secs(12);

pub struct ModelJudge {
    store: Arc<ConfigStore>,
}

impl ModelJudge {
    pub fn new(store: Arc<ConfigStore>) -> Self {
        Self { store }
    }
}

#[async_trait]
impl RiskJudge for ModelJudge {
    async fn judge(&self, facts: &RiskFacts) -> Option<Risk> {
        let (_handle, signal) = turn::TurnAbortHandle::new();
        let details = details(facts);
        let reply = turn::run_plain_task(&self.store, prompts::ACTION_RISK, &details, signal);
        match tokio::time::timeout(TIMEOUT, reply).await {
            Ok(Ok(reply)) => level(&reply.text),
            Ok(Err(error)) => {
                log::warn!("action risk unavailable: {error}");
                None
            }
            Err(_) => {
                log::warn!("action risk took more than {}s", TIMEOUT.as_secs());
                None
            }
        }
    }
}

fn details(facts: &RiskFacts) -> String {
    for_the_model(json!({
        "user_request": facts.request,
        "action": facts.action,
        "purpose": facts.purpose,
        "arguments": shorten(&facts.arguments),
        "element_under_pointer": facts.screen.element,
        "window_title": facts.screen.window,
        "after_reading_outside_content": facts.after_outside_content,
    }))
}

/// Exactly one level in the reply. Two ("safe, not critical") is not an answer.
fn level(reply: &str) -> Option<Risk> {
    let reply = crate::modules::voice::strip_emotion_tags(reply).to_lowercase();
    let mut found: Vec<Risk> = reply
        .split(|c: char| !c.is_alphanumeric())
        .filter_map(|word| match word {
            "safe" => Some(Risk::Harmless),
            "caution" => Some(Risk::Caution),
            "critical" => Some(Risk::Critical),
            _ => None,
        })
        .collect();
    found.dedup();
    match found.as_slice() {
        [only] => Some(*only),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Whatever is not one clear level must end in a question to the user, never in a free pass.
    #[test]
    fn only_one_clear_level_counts() {
        assert_eq!(level("<|NEUTRAL|> Safe."), Some(Risk::Harmless));
        assert_eq!(level("caution"), Some(Risk::Caution));
        assert_eq!(level("**CRITICAL**"), Some(Risk::Critical));
        for unclear in ["", "I cannot tell", "safe, not critical", "unsafe"] {
            assert_eq!(level(unclear), None, "{unclear}");
        }
    }
}
