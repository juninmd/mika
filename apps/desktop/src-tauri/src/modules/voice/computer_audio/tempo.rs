//! The beat of a song: how fast it goes, and when the last beat fell. Pure.
//!
//! Spectral flux says where notes start, its autocorrelation says how far apart the strong ones are, and a comb
//! over that distance finds where they fall. The avatar follows the grid from there, so the delay between the
//! speakers and this analysis does not put her behind the music.

use std::time::Duration;

use realfft::RealFftPlanner;

use super::SAMPLE_RATE;

const FRAME: usize = 512;
const HOP: usize = 160;
const HOPS_PER_SEC: f32 = (SAMPLE_RATE / HOP) as f32;
const MIN_BPM: f32 = 70.0;
const MAX_BPM: f32 = 180.0;
/// People nod nearest to this one when a song fits both 60 and 120.
const USUAL_BPM: f32 = 110.0;
/// Below this share of the energy of the envelope nothing repeats: talk, noise, an intro without rhythm.
const MIN_REPEAT: f32 = 0.1;
/// The local mean that a note must rise above.
const LOCAL: usize = 20;

#[derive(Debug, Clone, Copy, PartialEq)]
pub(super) struct Tempo {
    pub(super) bpm: f32,
    /// From the last beat to the end of the samples.
    pub(super) since_beat: Duration,
}

/// How much new sound each hop brings, without the slow part.
fn onsets(samples: &[f32]) -> Vec<f32> {
    let fft = RealFftPlanner::<f32>::new().plan_fft_forward(FRAME);
    let (mut input, mut spectrum) = (fft.make_input_vec(), fft.make_output_vec());
    let mut before = vec![0.0f32; spectrum.len()];
    let mut flux = Vec::with_capacity(samples.len() / HOP);
    for frame in samples.windows(FRAME).step_by(HOP) {
        for (i, (slot, sample)) in input.iter_mut().zip(frame).enumerate() {
            *slot = sample * (std::f32::consts::PI * i as f32 / FRAME as f32).sin();
        }
        if fft.process(&mut input, &mut spectrum).is_err() {
            return Vec::new();
        }
        let mut rise = 0.0;
        for (bin, last) in spectrum.iter().zip(&mut before) {
            let level = (1.0 + 10.0 * bin.norm()).ln();
            rise += (level - *last).max(0.0);
            *last = level;
        }
        flux.push(rise / before.len() as f32);
    }
    // The first frame rises from nothing.
    if let Some(first) = flux.first_mut() {
        *first = 0.0;
    }
    above_local_mean(&flux)
}

fn above_local_mean(flux: &[f32]) -> Vec<f32> {
    let mean = |i: usize| {
        let around = &flux[i.saturating_sub(LOCAL)..(i + LOCAL + 1).min(flux.len())];
        around.iter().sum::<f32>() / around.len() as f32
    };
    (0..flux.len()).map(|i| (flux[i] - mean(i)).max(0.0)).collect()
}

/// Hops between two beats, or `None` when nothing repeats.
fn period(onsets: &[f32]) -> Option<f32> {
    let mean = onsets.iter().sum::<f32>() / onsets.len().max(1) as f32;
    // Around the mean: what is always positive looks alike at any distance.
    let onsets: Vec<f32> = onsets.iter().map(|onset| onset - mean).collect();
    let repeat = |lag: usize| onsets.iter().zip(&onsets[lag..]).map(|(a, b)| a * b).sum::<f32>() / (onsets.len() - lag) as f32;
    let energy = repeat(0);
    let (shortest, longest) = ((60.0 * HOPS_PER_SEC / MAX_BPM) as usize, (60.0 * HOPS_PER_SEC / MIN_BPM) as usize);
    if energy <= 0.0 || onsets.len() < 3 * longest {
        return None;
    }
    let score = |lag: usize| {
        let octaves = (60.0 * HOPS_PER_SEC / lag as f32 / USUAL_BPM).log2();
        // The next beat but one has to be there too: a syncopated bass alone repeats once.
        (repeat(lag) + 0.5 * repeat(2 * lag)) * (-0.5 * octaves * octaves).exp()
    };
    let best = (shortest..=longest).max_by(|a, b| score(*a).total_cmp(&score(*b)))?;
    if repeat(best) < MIN_REPEAT * energy {
        return None;
    }
    let (left, top, right) = (score(best - 1), score(best), score(best + 1));
    let bend = left - 2.0 * top + right;
    let shift = if bend < 0.0 { (0.5 * (left - right) / bend).clamp(-0.5, 0.5) } else { 0.0 };
    Some(best as f32 + shift)
}

/// Hops from the last beat to the end.
fn since_beat(onsets: &[f32], period: f32) -> f32 {
    let hit = |back: usize| {
        let beats = (0..).map(|n| back as f32 + n as f32 * period).take_while(|at| *at < onsets.len() as f32 - 1.0);
        beats.map(|at| onsets[onsets.len() - 1 - at.round() as usize]).sum::<f32>()
    };
    (0..period as usize).max_by(|a, b| hit(*a).total_cmp(&hit(*b))).unwrap_or(0) as f32
}

pub(super) fn find(samples: &[f32]) -> Option<Tempo> {
    let onsets = onsets(samples);
    let period = period(&onsets)?;
    // A note shows up once it reaches the middle of the frame, and the last hops may not fill one.
    let tail = samples.len() - (onsets.len() - 1) * HOP - FRAME / 2;
    let hops = since_beat(&onsets, period);
    Some(Tempo { bpm: 60.0 * HOPS_PER_SEC / period, since_beat: Duration::from_secs_f32(hops / HOPS_PER_SEC + tail as f32 / SAMPLE_RATE as f32) })
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Kick on every beat, a softer hat between two, over a held chord.
    fn song(bpm: f32, seconds: f32) -> Vec<f32> {
        let beat = 60.0 / bpm;
        (0..(seconds * SAMPLE_RATE as f32) as usize)
            .map(|i| {
                let t = i as f32 / SAMPLE_RATE as f32;
                let (on, off) = (t % beat, (t + beat / 2.0) % beat);
                let tone = |hz: f32| (std::f32::consts::TAU * hz * t).sin();
                0.6 * tone(70.0) * (-on * 18.0).exp() + 0.01 * tone(5_000.0) * (-off * 60.0).exp() + 0.05 * (tone(220.0) + tone(277.0))
            })
            .collect()
    }

    #[test]
    fn the_grid_falls_on_the_kicks_of_songs_of_different_speeds() {
        for bpm in [78.0, 96.0, 120.0, 140.0] {
            let seconds = 8.0;
            let found = find(&song(bpm, seconds)).unwrap_or_else(|| panic!("no beat at {bpm}"));
            assert!((found.bpm - bpm).abs() < 1.5, "{bpm}: {found:?}");
            let beat = 60.0 / bpm;
            let off = (found.since_beat.as_secs_f32() - seconds % beat).rem_euclid(beat);
            assert!(off.min(beat - off) < 0.04, "{bpm}: {off} s away from the kick, {found:?}");
        }
    }

    #[test]
    fn a_steady_noise_and_too_little_sound_have_no_beat() {
        let mut seed = 7u32;
        let mut noise = || {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            seed as f32 / u32::MAX as f32 - 0.5
        };
        let hiss: Vec<f32> = (0..8 * SAMPLE_RATE).map(|_| 0.3 * noise()).collect();
        assert_eq!(find(&hiss), None);
        assert_eq!(find(&song(120.0, 1.0)), None);
        assert_eq!(find(&[]), None);
    }
}
