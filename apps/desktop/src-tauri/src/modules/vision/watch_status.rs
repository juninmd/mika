//! Why the periodic watcher's last look did or did not become an observation.
//!
//! Every gate of [`super::watcher`] skips in silence (`log::debug!`), so an idle live monitor looked
//! broken: the same empty card meant "same screen", "blocked app" or "provider down". The monitor
//! reads this through [`super::monitor_history`]'s channel. It carries no screen content.

use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub(super) enum WatchOutcome {
    /// `vision.visionAssistActive` is off: only on-demand looks happen.
    AssistOff,
    /// The commentary chance did not come up for this slot.
    NotDrawn,
    ProviderBlocked,
    CaptureRefused,
    Unchanged,
    LowTextDensity,
    /// The decision model saw nothing worth the expensive analysis.
    NothingNotable,
    Observed,
    /// Analyzed, but spontaneous comments are off, so no observation was published.
    CommentsOff,
    TenseGame,
    AnalysisFailed,
    /// No focused-window probe (Wayland): periodic capture never runs.
    NoWindowProbe,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub(super) struct WatchStatus {
    pub outcome: WatchOutcome,
    pub at: u64,
}

static LAST: Mutex<Option<WatchStatus>> = Mutex::new(None);

pub(super) fn note(outcome: WatchOutcome) {
    let at = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0);
    *LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner()) = Some(WatchStatus { outcome, at });
}

pub(super) fn last() -> Option<WatchStatus> {
    *LAST.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The renderer picks its sentence by this string; a rename here would show an untranslated key.
    #[test]
    fn every_outcome_has_a_sentence_in_the_typescript_dictionary() {
        use WatchOutcome::*;
        let dict = include_str!("../../../../../../packages/sdk/src/i18n/translation-dict.ts");
        for outcome in [
            AssistOff, NotDrawn, ProviderBlocked, CaptureRefused, Unchanged, LowTextDensity, NothingNotable, Observed,
            CommentsOff, TenseGame, AnalysisFailed, NoWindowProbe,
        ] {
            let name = serde_json::to_value(outcome).unwrap();
            let key = format!("'settings.vision.monitor.watch.{}'", name.as_str().unwrap());
            assert!(dict.contains(&key), "{key} missing");
        }
    }
}
