//! What the speakers get (44.1 or 48 kHz, one or more channels) → 16 kHz mono, what the classifier and the
//! speech-to-text take.

use super::SAMPLE_RATE;

/// Each output sample is the mean of the input it covers. That is also the low-pass filter: plain decimation
/// would fold the "s" sounds back onto the voice.
pub(super) struct Resampler {
    channels: usize,
    /// Input frames for one output sample.
    ratio: f64,
    sum: f64,
    covered: f64,
}

impl Resampler {
    pub(super) fn new(rate: u32, channels: usize) -> Self {
        Self { channels: channels.max(1), ratio: (f64::from(rate) / SAMPLE_RATE as f64).max(1.0), sum: 0.0, covered: 0.0 }
    }

    pub(super) fn feed(&mut self, interleaved: &[f32]) -> Vec<f32> {
        let mut out = Vec::with_capacity((interleaved.len() as f64 / self.channels as f64 / self.ratio) as usize + 1);
        for frame in interleaved.chunks_exact(self.channels) {
            let mono = f64::from(frame.iter().sum::<f32>()) / self.channels as f64;
            let room = self.ratio - self.covered;
            if room > 1.0 {
                self.sum += mono;
                self.covered += 1.0;
                continue;
            }
            out.push(((self.sum + mono * room) / self.ratio) as f32);
            self.sum = mono * (1.0 - room);
            self.covered = 1.0 - room;
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tone(rate: u32, hz: f32, seconds: f32) -> Vec<f32> {
        (0..(rate as f32 * seconds) as usize).map(|i| (i as f32 / rate as f32 * hz * std::f32::consts::TAU).sin()).collect()
    }

    fn crossings(samples: &[f32]) -> usize {
        samples.windows(2).filter(|w| w[0] < 0.0 && w[1] >= 0.0).count()
    }

    fn rms(samples: &[f32]) -> f32 {
        (samples.iter().map(|s| s * s).sum::<f32>() / samples.len() as f32).sqrt()
    }

    #[test]
    fn a_voice_pitch_keeps_its_frequency_and_length_at_the_common_rates() {
        for rate in [44_100, 48_000, 96_000] {
            let stereo: Vec<f32> = tone(rate, 200.0, 1.0).into_iter().flat_map(|s| [s, s]).collect();
            let mut resampler = Resampler::new(rate, 2);
            // Fed in the uneven blocks that a sound card delivers.
            let out: Vec<f32> = stereo.chunks(2 * 441).flat_map(|block| resampler.feed(block)).collect();
            assert!((out.len() as i64 - SAMPLE_RATE as i64).abs() <= 1, "{rate}: {}", out.len());
            assert!((199..=201).contains(&crossings(&out)), "{rate}: {}", crossings(&out));
            assert!((rms(&out) - std::f32::consts::FRAC_1_SQRT_2).abs() < 0.02, "{rate}: {}", rms(&out));
        }
    }

    #[test]
    fn what_16_khz_cannot_hold_is_weakened_instead_of_folded_onto_the_voice() {
        let out = Resampler::new(48_000, 1).feed(&tone(48_000, 15_000.0, 0.5));
        assert!(rms(&out) < 0.2, "{}", rms(&out));
    }
}
