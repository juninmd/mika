//! Whether a call stops at the approval dialog, by the user's permission mode (`brain.permissionMode`).
//! The levels are in `tools/risk.rs`; the dialog and what it remembers are in `broker.rs`.

use std::sync::Arc;
use std::time::Instant;

use serde_json::Value;

use super::{ToolOrigin, ToolRegistry};
use crate::config::store::ConfigStore;
use crate::modules::integrations::telegram_approval;
use crate::modules::tools::risk::{self, PermissionMode, Risk, RiskFacts, RiskJudge};
use crate::modules::tools::untrusted_lock_risk::Screen;
use crate::modules::tools::{grants, untrusted_lock};

/// What was decided about one call. `can_remember`: the answer may become a grant.
pub(super) struct Ruling {
    pub ask: bool,
    /// `None`: nobody could tell.
    pub risk: Option<Risk>,
    pub can_remember: bool,
}

impl Ruling {
    pub fn dangerous() -> Self {
        Self { ask: true, risk: Some(Risk::Critical), can_remember: false }
    }
}

impl ToolRegistry {
    pub fn set_risk_judge(&self, judge: Arc<dyn RiskJudge>) {
        *self.risk_judge.write().unwrap_or_else(|e| e.into_inner()) = Some(judge);
    }

    /// "Always allow" counts in every mode. After Mika read outside content the call may be somebody
    /// else's idea: it is checked anyway, and the answer is not kept.
    #[allow(clippy::too_many_arguments)]
    pub(super) async fn rule(&self, origin: ToolOrigin, store: Option<&ConfigStore>, name: &str, args: &Value, keys: &grants::GrantKeys, destructive: bool, purpose: Option<String>) -> Ruling {
        let mode = PermissionMode::from_config(store.and_then(|store| store.get(PermissionMode::PATH)).as_ref());
        let granted = self.is_granted(store, keys);
        let facts = self.risk_facts(store, name, args, purpose);
        if origin != ToolOrigin::Llm {
            return Self::rule_for_the_users_click(mode, granted, risk::known_risk(name, args, &facts));
        }
        // One grant of `computer` stands for every click, so it never covers the "Comprar" button.
        let covers_everything = Self::normalize_name(name) == "computer";
        if granted && !facts.after_outside_content && !covers_everything {
            return Ruling { ask: false, risk: None, can_remember: true };
        }
        if mode == PermissionMode::Ask {
            let fresh = untrusted_lock::requires_fresh_approval(store, origin, name, args, destructive, Instant::now()).is_some();
            // At the computer the dialog is enough, and no model call is spent on it. The phone needs to know.
            let risk = if telegram_approval::is_answering() { self.assess(name, args, facts).await } else { risk::known_risk(name, args, &facts) };
            let beyond_the_grant = risk == Some(Risk::Critical) && covers_everything;
            return Ruling { ask: fresh || !granted || beyond_the_grant, risk, can_remember: !fresh && !beyond_the_grant };
        }
        let after_outside_content = facts.after_outside_content;
        let risk = self.assess(name, args, facts).await;
        log::info!("permission mode {mode:?}: {name} is {risk:?}");
        let critical = risk == Some(Risk::Critical);
        let ask = match risk {
            Some(Risk::Caution) => mode.asks_for(Risk::Caution) && !granted,
            Some(risk) => mode.asks_for(risk),
            None => !granted || after_outside_content,
        };
        Ruling { ask, risk, can_remember: !after_outside_content && !(critical && covers_everything) }
    }

    /// The click is already the user's own decision: no model weighs it.
    fn rule_for_the_users_click(mode: PermissionMode, granted: bool, risk: Option<Risk>) -> Ruling {
        let skips = match mode {
            PermissionMode::Ask => false,
            PermissionMode::Auto => risk == Some(Risk::Harmless),
            PermissionMode::Yolo => true,
        };
        Ruling { ask: !skips && !granted, risk, can_remember: true }
    }

    /// The level from the call itself or from the judge. `None`: nobody could tell.
    async fn assess(&self, name: &str, args: &Value, mut facts: RiskFacts) -> Option<Risk> {
        facts.screen = crate::modules::features::computer_use::screen_facts(name, args).await;
        if let Some(risk) = risk::known_risk(name, args, &facts) {
            return Some(risk);
        }
        let judge = self.risk_judge.read().unwrap_or_else(|e| e.into_inner()).clone()?;
        judge.judge(&facts).await
    }

    fn risk_facts(&self, store: Option<&ConfigStore>, name: &str, args: &Value, purpose: Option<String>) -> RiskFacts {
        RiskFacts {
            action: name.to_string(),
            purpose: purpose.or_else(|| self.get(name).and_then(|tool| tool.description)),
            arguments: args.clone(),
            request: untrusted_lock::user_request(),
            screen: Screen::default(),
            after_outside_content: untrusted_lock::read_outside_content(store, Instant::now()),
        }
    }
}

#[cfg(test)]
#[path = "permission_tests.rs"]
mod tests;

#[cfg(test)]
#[path = "injection_tests.rs"]
mod injection_tests;
