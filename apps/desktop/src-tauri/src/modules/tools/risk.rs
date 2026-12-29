//! How dangerous one call of the MODEL is, for the automatic and yolo permission modes
//! (`brain.permissionMode`, applied in `registry/broker.rs`).
//!
//! Three levels. [`Risk::Harmless`] never asks. [`Risk::Caution`] asks in the automatic mode.
//! [`Risk::Critical`] (cannot be undone, spends money, gives access away) asks in every mode.
//!
//! [`known_risk`] settles in code what the action itself tells: scrolling is harmless, erasing the
//! history is critical whatever anybody says. What depends on meaning (an MCP tool, a "Confirm" button,
//! text the user did not dictate) comes back as `None` and goes to the [`RiskJudge`], a model that sees
//! only this call and the user's own words. No judge, no answer or an unclear one means asking.

use async_trait::async_trait;
use serde_json::Value;

use super::untrusted_lock_risk::{close_was_asked_for, computer_risk, link_was_asked_for, Screen};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Risk {
    Harmless,
    Caution,
    Critical,
}

/// `brain.permissionMode`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum PermissionMode {
    /// Asks before every call that can have an effect.
    Ask,
    /// Asks only before what may be dangerous.
    Auto,
    /// Asks only before what is critical or cannot be undone.
    Yolo,
}

impl PermissionMode {
    pub(crate) const PATH: &'static str = "brain.permissionMode";

    /// Without a store (incomplete boot) or with an unknown value it asks.
    pub(crate) fn from_config(value: Option<&Value>) -> Self {
        match value.and_then(Value::as_str) {
            Some("auto") => Self::Auto,
            Some("yolo") => Self::Yolo,
            _ => Self::Ask,
        }
    }

    pub(crate) fn asks_for(self, risk: Risk) -> bool {
        match self {
            Self::Ask => true,
            Self::Auto => risk >= Risk::Caution,
            Self::Yolo => risk == Risk::Critical,
        }
    }
}

/// One call to be judged. `request` is what the user typed or said in this turn, empty when the turn
/// started some other way; `screen` is what is under the pointer.
#[derive(Debug, Clone)]
pub struct RiskFacts {
    pub action: String,
    pub purpose: Option<String>,
    pub arguments: Value,
    pub request: String,
    pub screen: Screen,
    /// Mika read a page, the screen or another program a moment ago: the call may be somebody else's idea.
    pub after_outside_content: bool,
}

#[async_trait]
pub trait RiskJudge: Send + Sync {
    /// `None` when it cannot tell.
    async fn judge(&self, facts: &RiskFacts) -> Option<Risk>;
}

/// What the call alone tells, or `None` when only its meaning can settle it.
pub(crate) fn known_risk(name: &str, args: &Value, facts: &RiskFacts) -> Option<Risk> {
    let action = args.get("action").and_then(Value::as_str).unwrap_or_default();
    match super::registry::ToolRegistry::normalize_name(name).as_str() {
        "clear_history" => Some(Risk::Critical),
        "memory_console" | "person_catalog" | "user_profile" | "habits" => memory_risk(action, facts.after_outside_content),
        "routine" => (!facts.after_outside_content).then_some(Risk::Harmless),
        // Runs in a sandbox with no files and no network.
        "code" => Some(Risk::Harmless),
        "steam" => Some(Risk::Harmless),
        "desktop" if action == "launch" => launch_risk(args, facts),
        // It asks about unsaved work by itself, so what matters is whose idea it was.
        "desktop" if action == "close" => close_was_asked_for(args.get("target").and_then(Value::as_str).unwrap_or_default(), &facts.request).then_some(Risk::Harmless),
        "computer" => computer_risk(args, facts),
        _ => None,
    }
}

/// Erasing what Mika remembers has no way back; writing does, so it matters only whose idea it was.
fn memory_risk(action: &str, after_outside_content: bool) -> Option<Risk> {
    if ["delete", "clear", "forget"].iter().any(|verb| action.starts_with(verb)) {
        return Some(Risk::Critical);
    }
    (!after_outside_content).then_some(Risk::Harmless)
}

/// An installed app opens with no argument, so nothing that Mika read can ride along. A link can.
fn launch_risk(args: &Value, facts: &RiskFacts) -> Option<Risk> {
    let target = args.get("target").and_then(Value::as_str).unwrap_or_default();
    let is_link = target.contains(':');
    (!is_link || !facts.after_outside_content || link_was_asked_for(target, &facts.request)).then_some(Risk::Harmless)
}

#[cfg(test)]
#[path = "risk_tests.rs"]
mod tests;
