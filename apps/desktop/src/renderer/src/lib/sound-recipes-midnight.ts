import type { SoundId } from './emote-sounds'
import type { SoundLayer } from './sound-recipes'

type MidnightSound = Extract<SoundId, 'count' | 'year' | 'headline' | 'finale'>

const UNEVEN = [1, 0.84, 1.18, 0.92, 1.3, 0.78] as const

/** A struck bell: the hum, the tierce and the bright partials, each dying at its own pace. */
const toll = (gain: number, count: number, every: number): SoundLayer[] =>
  [
    [262, 2.6, 0.5],
    [523, 2, 0.6],
    [622, 1.6, 0.34],
    [1046, 1.1, 0.3],
    [1568, 0.6, 0.18],
  ].map(([pitch, seconds, share]) => ({
    source: 'sine',
    from: pitch,
    to: pitch * 0.998,
    gain: gain * share,
    seconds,
    repeat: { count, every },
  }))

export const MIDNIGHT_SOUNDS: Record<MidnightSound, readonly SoundLayer[]> = {
  count: [
    { source: 'sine', from: 150, to: 52, gain: 1, seconds: 0.42 },
    { source: 'triangle', from: 988, to: 980, gain: 0.45, seconds: 0.5 },
    { source: 'noise', filter: 'highpass', from: 5200, to: 4600, gain: 0.12, seconds: 0.04 },
  ],
  headline: [
    { source: 'noise', filter: 'highpass', from: 5400, to: 3600, gain: 0.3, seconds: 1.8 },
    ...[523, 659, 784, 1046].map(
      (pitch, i): SoundLayer => ({
        source: 'sawtooth',
        from: pitch,
        to: pitch,
        gain: 0.055,
        seconds: 1.5,
        at: i * 0.07,
        attack: 0.03,
      }),
    ),
    ...toll(0.4, 1, 1),
  ],
  // Twelve strokes, as the clock tower would.
  year: toll(0.42, 12, 1.15),
  finale: [
    {
      source: 'sine',
      from: 700,
      to: 2100,
      gain: 0.05,
      seconds: 0.5,
      attack: 0.12,
      repeat: { count: 14, every: 1.02, jitter: 0.3, notes: UNEVEN },
    },
    {
      source: 'noise',
      filter: 'lowpass',
      from: 820,
      to: 60,
      gain: 0.7,
      seconds: 0.7,
      at: 0.6,
      repeat: { count: 30, every: 0.45, jitter: 0.2, notes: UNEVEN },
    },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 4600,
      to: 3100,
      gain: 0.17,
      seconds: 0.03,
      at: 1,
      repeat: { count: 150, every: 0.094, jitter: 0.07, notes: UNEVEN },
    },
  ],
}
