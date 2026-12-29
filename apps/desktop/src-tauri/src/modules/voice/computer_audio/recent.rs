//! The last minute of sound, 16 kHz mono, in memory only.

use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// How far back she can hear. One minute is under 4 MB, and what the owner asks about is what just played.
pub(super) const KEPT: Duration = Duration::from_secs(60);

/// A system that goes quiet sends nothing: two blocks further apart than this are not one stretch of sound.
const HOLE: Duration = Duration::from_millis(400);

#[derive(Default)]
pub(super) struct Recent {
    blocks: VecDeque<(Instant, Vec<f32>)>,
    /// The last time that the window in focus was seen not to be a private one. What came after it may belong
    /// to the bank app that just opened, so nobody gets it yet.
    checked: Option<Instant>,
}

impl Recent {
    pub(super) fn push(&mut self, now: Instant, samples: &[f32]) {
        self.forget_older_than(now, KEPT);
        self.blocks.push_back((now, samples.to_vec()));
    }

    pub(super) fn confirm(&mut self, at: Instant) {
        self.checked = Some(at);
    }

    /// A private app is in focus, since some moment after the last look.
    pub(super) fn drop_unconfirmed(&mut self) {
        let checked = self.checked;
        self.blocks.retain(|(at, _)| checked.is_some_and(|checked| *at <= checked));
    }

    /// By the clock, not by the amount of sound: a system that stays quiet sends nothing at all, and what
    /// played ten minutes ago is not "now".
    pub(super) fn forget_older_than(&mut self, now: Instant, age: Duration) {
        while self.blocks.front().is_some_and(|(at, _)| now.saturating_duration_since(*at) > age) {
            self.blocks.pop_front();
        }
    }

    /// What may be told of the last `window`.
    fn told(&self, now: Instant, window: Duration) -> impl DoubleEndedIterator<Item = &(Instant, Vec<f32>)> {
        let confirmed = |at: &Instant| self.checked.is_some_and(|checked| *at <= checked);
        self.blocks.iter().filter(move |(at, _)| confirmed(at) && now.saturating_duration_since(*at) <= window)
    }

    pub(super) fn last(&self, now: Instant, window: Duration) -> Vec<f32> {
        self.told(now, window).flat_map(|(_, samples)| samples).copied().collect()
    }

    /// The sound still going on, without a hole that would shift its beat, and when its last sample came.
    /// `None`: it stopped.
    pub(super) fn unbroken(&self, now: Instant, window: Duration) -> Option<(Vec<f32>, Instant)> {
        let end = self.told(now, window).next_back()?.0;
        let checked = self.checked?;
        if checked.saturating_duration_since(end) > HOLE {
            return None;
        }
        let mut next = end;
        let mut blocks: Vec<&[f32]> = Vec::new();
        for (at, samples) in self.told(now, window).rev() {
            if next.saturating_duration_since(*at) > HOLE {
                break;
            }
            next = *at;
            blocks.push(samples);
        }
        Some((blocks.into_iter().rev().flatten().copied().collect(), end))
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
        recent.confirm(start + 30 * SECOND);
        recent.forget_older_than(start + 70 * SECOND, KEPT);
        assert_eq!(recent.last(start + 70 * SECOND, KEPT), vec![0.2; 4]);
        assert!(recent.last(start + 600 * SECOND, KEPT).is_empty(), "ten minutes later it is not what is playing");
    }

    /// The look at the window in focus comes twice a second: the voice message that starts right after one must
    /// be out of reach before the next look, and gone after it.
    #[test]
    fn sound_since_the_last_look_is_neither_told_nor_kept_when_a_private_app_opened() {
        let start = Instant::now();
        let mut recent = Recent::default();
        recent.push(start, &[0.1]);
        recent.confirm(start);
        recent.push(start + SECOND, &[0.9]);
        assert_eq!(recent.last(start + SECOND, KEPT), vec![0.1]);
        recent.drop_unconfirmed();
        recent.confirm(start + 2 * SECOND);
        assert_eq!(recent.last(start + 2 * SECOND, KEPT), vec![0.1]);
    }

    #[test]
    fn a_song_after_a_pause_starts_after_the_pause_and_one_that_stopped_is_not_going_on() {
        let start = Instant::now();
        let mut recent = Recent::default();
        let step = Duration::from_millis(200);
        for (nth, value) in [(0, 0.1), (1, 0.2), (10, 0.3), (11, 0.4)] {
            recent.push(start + nth * step, &[value]);
        }
        recent.confirm(start + 11 * step);
        assert_eq!(recent.unbroken(start + 11 * step, KEPT), Some((vec![0.3, 0.4], start + 11 * step)));
        recent.confirm(start + 20 * step);
        assert_eq!(recent.unbroken(start + 20 * step, KEPT), None);
    }

    #[test]
    fn a_shorter_window_takes_the_newest_sound_in_order() {
        let start = Instant::now();
        let mut recent = Recent::default();
        for second in 0..5u32 {
            recent.push(start + second * SECOND, &[second as f32]);
        }
        recent.confirm(start + 4 * SECOND);
        assert_eq!(recent.last(start + 4 * SECOND, 2 * SECOND), vec![2.0, 3.0, 4.0]);
    }
}
