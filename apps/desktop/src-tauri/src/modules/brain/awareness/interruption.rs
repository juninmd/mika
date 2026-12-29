//! The user talked over her. Their words become an ordinary chat turn, sent by the window like any other
//! (`useShellVoice.ts`), so it has tools and stays in the history. This only tells that turn how much of
//! the reply before it was heard.

use std::sync::Mutex;
use std::time::{Duration, Instant};

use super::prompts;

/// Their sentence still has to end and be transcribed; past this, what comes is another subject.
const FRESH: Duration = Duration::from_secs(30);

/// When, and what had been said: the next turn clears the tracker before its prompt is built.
static CUT_OFF: Mutex<Option<(Instant, String)>> = Mutex::new(None);

/// She was talking and the user started to.
pub(crate) fn cut_off() {
    let heard = crate::modules::voice::speak_guard::spoken_prefix();
    *CUT_OFF.lock().unwrap_or_else(|e| e.into_inner()) = Some((Instant::now(), heard));
}

/// For the first turn after the cut, once.
pub(crate) fn prompt_block() -> Option<String> {
    let (at, heard) = CUT_OFF.lock().unwrap_or_else(|e| e.into_inner()).take()?;
    block(at.elapsed(), &heard)
}

fn block(since: Duration, heard: &str) -> Option<String> {
    let heard = heard.trim();
    if since > FRESH || heard.is_empty() {
        return None;
    }
    prompts::cut_off(heard).inspect_err(|error| log::error!("interrupção: prompt não carregou: {error}")).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_turn_after_a_cut_knows_what_was_heard() {
        assert!(block(Duration::from_secs(2), " eu ia dizer ").unwrap().contains("\"eu ia dizer\""));
        assert_eq!(block(Duration::from_secs(2), "  "), None, "nothing had been said yet");
        assert_eq!(block(FRESH + Duration::from_secs(1), "eu ia dizer"), None, "too long ago to be about this");
    }
}
