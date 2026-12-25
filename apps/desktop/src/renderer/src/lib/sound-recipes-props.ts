import type { EmoteSoundId } from './emote-sounds'
import type { SoundLayer } from './sound-recipes'

type PropSound = Extract<
  EmoteSoundId,
  'slurp' | 'crunch' | 'pop' | 'puff' | 'arcade' | 'click' | 'twang' | 'rattle' | 'saber' | 'snap' | 'pour'
>

const UNEVEN = [1, 1.22, 0.86, 1.4, 1.08] as const

/** What the snacks, the toys and the stage objects sound like. */
export const PROP_SOUNDS: Record<PropSound, readonly SoundLayer[]> = {
  slurp: [
    { source: 'noise', filter: 'bandpass', q: 5, from: 700, to: 2600, gain: 0.45, seconds: 0.5, attack: 0.12 },
    {
      source: 'sine',
      from: 300,
      to: 620,
      gain: 0.1,
      seconds: 0.06,
      repeat: { count: 7, every: 0.065, jitter: 0.03, notes: UNEVEN },
    },
  ],
  crunch: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 1.2,
      from: 2100,
      to: 900,
      gain: 0.5,
      seconds: 0.06,
      repeat: { count: 5, every: 0.05, jitter: 0.03, notes: UNEVEN },
    },
  ],
  pop: [
    {
      source: 'sine',
      from: 260,
      to: 720,
      gain: 0.3,
      seconds: 0.045,
      repeat: { count: 13, every: 0.11, jitter: 0.09, notes: UNEVEN },
    },
  ],
  puff: [{ source: 'noise', filter: 'lowpass', from: 2400, to: 500, gain: 0.35, seconds: 0.4, attack: 0.08 }],
  arcade: [
    {
      source: 'square',
      from: 440,
      to: 440,
      gain: 0.07,
      seconds: 0.09,
      repeat: { count: 16, every: 0.13, notes: [1, 1.5, 1.26, 2, 1.68, 1.5] },
    },
  ],
  click: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 2900,
      to: 1700,
      gain: 0.4,
      seconds: 0.028,
      repeat: { count: 9, every: 0.28, jitter: 0.02, notes: UNEVEN },
    },
  ],
  twang: [
    { source: 'triangle', from: 330, to: 196, gain: 0.45, seconds: 0.35 },
    { source: 'noise', filter: 'bandpass', q: 1.4, from: 900, to: 2600, gain: 0.35, seconds: 0.22, attack: 0.05 },
  ],
  rattle: [
    {
      source: 'noise',
      filter: 'highpass',
      from: 5200,
      to: 4300,
      gain: 0.28,
      seconds: 0.055,
      repeat: { count: 7, every: 0.144, notes: [1, 1.15] },
    },
  ],
  saber: [
    { source: 'noise', filter: 'bandpass', q: 2, from: 500, to: 3200, gain: 0.3, seconds: 0.3, attack: 0.05 },
    { source: 'sawtooth', from: 92, to: 98, gain: 0.12, seconds: 2.1, at: 0.12, attack: 0.25 },
    { source: 'sine', from: 184, to: 190, gain: 0.14, seconds: 2.1, at: 0.12, attack: 0.25 },
  ],
  snap: [
    { source: 'noise', filter: 'bandpass', q: 2, from: 3600, to: 2400, gain: 0.55, seconds: 0.03 },
    { source: 'noise', filter: 'bandpass', q: 2, from: 2300, to: 1300, gain: 0.5, seconds: 0.045, at: 0.075 },
    { source: 'sine', from: 2400, to: 5200, gain: 0.04, seconds: 0.7, at: 0.2, attack: 0.3 },
  ],
  pour: [
    { source: 'noise', filter: 'bandpass', q: 1, from: 1500, to: 1900, gain: 0.16, seconds: 0.95, attack: 0.15 },
    {
      source: 'sine',
      from: 700,
      to: 1200,
      gain: 0.09,
      seconds: 0.05,
      repeat: { count: 12, every: 0.075, jitter: 0.05, notes: UNEVEN },
    },
  ],
}
