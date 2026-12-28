//! The last minute of sound, 16 kHz mono, in memory only.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// How far back she can hear. One minute is under 4 MB, and what the owner asks about is what just played.
pub(super) const KEPT: Duration = Duration::from_secs(60);

#[derive(Default)]
pub(super) struct Recent(VecDeque<(Instant, Vec<f32>)>);

impl Recent {
    pub(super) fn push(&mut self, now: Instant, samples: &[f32]) {
        self.forget_older_than(now, KEPT);
        self.0.push_back((now, samples.to_vec()));
    }

    /// By the clock, not by the amount of sound: a system that stays quiet sends nothing at all, and what
    /// played ten minutes ago is not "now".
    pub(super) fn forget_older_than(&mut self, now: Instant, age: Duration) {
        while self.0.front().is_some_and(|(at, _)| now.saturating_duration_since(*at) > age) {
            self.0.pop_front();
        }
    }

    pub(super) fn last(&self, now: Instant, window: Duration) -> Vec<f32> {
        self.0.iter().filter(|(at, _)| now.saturating_duration_since(*at) <= window).flat_map(|(_, samples)| samples).copied().collect()
    }

    pub(super) fn clear(&mut self) {
        self.0.clear();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECOND: Duration = Duration::from_secs(1);

    #[test]
    fn sound_older_than_a_minute_is_gone_even_with_nothing_playing_since() {
        let start = Instant::now();
        let mut recent = Recent::default();
        recent.push(start, &[0.1; 4]);
        recent.push(start + 30 * SECOND, &[0.2; 4]);
        recent.forget_older_than(start + 70 * SECOND, KEPT);
        assert_eq!(recent.last(start + 70 * SECOND, KEPT), vec![0.2; 4]);
        assert!(recent.last(start + 600 * SECOND, KEPT).is_empty(), "ten minutes later it is not what is playing");
    }

    #[test]
    fn a_shorter_window_takes_the_newest_sound_in_order() {
        let start = Instant::now();
        let mut recent = Recent::default();
        for second in 0..5u32 {
            recent.push(start + second * SECOND, &[second as f32]);
        }
        assert_eq!(recent.last(start + 4 * SECOND, 2 * SECOND), vec![2.0, 3.0, 4.0]);
    }
}
