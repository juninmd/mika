import type { SoundId } from './emote-sounds'
import type { SoundLayer } from './sound-recipes'

type FestiveSound = Extract<
  SoundId,
  | 'gifts'
  | 'snowfall'
  | 'fireworks'
  | 'streamers'
  | 'eggs'
  | 'bats'
  | 'boo'
  | 'die-roll'
  | 'sleigh'
  | 'beep'
  | 'pandeiro'
  | 'campfire'
  | 'spooky'
  | 'gulp'
>

const UNEVEN = [1, 1.22, 0.86, 1.4, 1.08] as const

const bells = (count: number, every: number, gain: number): SoundLayer[] => [
  {
    source: 'triangle',
    from: 2093,
    to: 2080,
    gain,
    seconds: 0.22,
    repeat: { count, every, notes: [1, 1.19, 1, 1.33] },
  },
  {
    source: 'noise',
    filter: 'highpass',
    from: 7200,
    to: 6400,
    gain: gain * 0.9,
    seconds: 0.07,
    repeat: { count: count * 2, every: every / 2, notes: [1, 1.1] },
  },
]

/** What the dates sound like. */
export const FESTIVE_SOUNDS: Record<FestiveSound, readonly SoundLayer[]> = {
  sleigh: bells(9, 0.17, 0.14),
  gifts: [
    { source: 'noise', filter: 'lowpass', from: 900, to: 160, gain: 0.6, seconds: 0.18 },
    ...bells(6, 0.12, 0.16),
  ],
  snowfall: [
    {
      source: 'sine',
      from: 1568,
      to: 1560,
      gain: 0.1,
      seconds: 0.9,
      attack: 0.02,
      repeat: { count: 7, every: 0.21, notes: [1, 1.26, 1.5, 1.89, 1.5, 2, 2.52] },
    },
  ],
  fireworks: [
    { source: 'sine', from: 620, to: 1900, gain: 0.07, seconds: 0.4, attack: 0.1 },
    {
      source: 'noise',
      filter: 'lowpass',
      from: 900,
      to: 70,
      gain: 0.7,
      seconds: 0.5,
      at: 0.45,
      repeat: { count: 6, every: 0.43, jitter: 0.05, notes: UNEVEN },
    },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 4300,
      to: 3000,
      gain: 0.2,
      seconds: 0.03,
      at: 0.7,
      repeat: { count: 34, every: 0.075, jitter: 0.05, notes: UNEVEN },
    },
  ],
  streamers: [
    { source: 'noise', filter: 'bandpass', q: 0.9, from: 700, to: 3800, gain: 0.5, seconds: 0.35, attack: 0.03 },
    { source: 'sawtooth', from: 330, to: 660, gain: 0.08, seconds: 0.4, at: 0.05, attack: 0.05 },
    {
      source: 'noise',
      filter: 'highpass',
      from: 4200,
      to: 3600,
      gain: 0.12,
      seconds: 0.09,
      at: 0.3,
      repeat: { count: 9, every: 0.11, jitter: 0.05, notes: UNEVEN },
    },
  ],
  eggs: [
    { source: 'noise', filter: 'bandpass', q: 1.2, from: 2600, to: 1000, gain: 0.5, seconds: 0.07 },
    {
      source: 'sine',
      from: 520,
      to: 1040,
      gain: 0.18,
      seconds: 0.12,
      at: 0.08,
      repeat: { count: 6, every: 0.08, notes: [1, 1.26, 1.5, 2, 1.5, 2.52] },
    },
  ],
  bats: [
    { source: 'sine', from: 150, to: 62, gain: 0.5, seconds: 0.6 },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 1.4,
      from: 900,
      to: 500,
      gain: 0.3,
      seconds: 0.055,
      repeat: { count: 18, every: 0.075, jitter: 0.03, notes: UNEVEN },
    },
    {
      source: 'sine',
      from: 4200,
      to: 5200,
      gain: 0.05,
      seconds: 0.05,
      at: 0.15,
      repeat: { count: 7, every: 0.16, jitter: 0.08, notes: UNEVEN },
    },
  ],
  boo: [
    { source: 'triangle', from: 330, to: 185, gain: 0.4, seconds: 0.95, attack: 0.05 },
    { source: 'sine', from: 660, to: 372, gain: 0.16, seconds: 0.95, attack: 0.08 },
    { source: 'noise', filter: 'bandpass', q: 1, from: 500, to: 260, gain: 0.22, seconds: 0.7, attack: 0.05 },
  ],
  spooky: [
    { source: 'sine', from: 392, to: 523, gain: 0.13, seconds: 0.8, attack: 0.3 },
    { source: 'sine', from: 523, to: 370, gain: 0.13, seconds: 1, at: 0.75, attack: 0.15 },
  ],
  'die-roll': [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 4,
      from: 2100,
      to: 1300,
      gain: 0.55,
      seconds: 0.035,
      repeat: { count: 7, every: 0.13, jitter: 0.03, notes: UNEVEN },
    },
    {
      source: 'triangle',
      from: 784,
      to: 784,
      gain: 0.2,
      seconds: 0.3,
      at: 0.96,
      repeat: { count: 3, every: 0.09, notes: [1, 1.5, 2] },
    },
  ],
  beep: [{ source: 'square', from: 880, to: 880, gain: 0.09, seconds: 0.13 }],
  // One bar at 150 BPM: open, tap, slap, tap.
  pandeiro: [
    { source: 'sine', from: 190, to: 95, gain: 0.55, seconds: 0.16, repeat: { count: 4, every: 0.4 } },
    {
      source: 'noise',
      filter: 'highpass',
      from: 6400,
      to: 5600,
      gain: 0.24,
      seconds: 0.05,
      repeat: { count: 16, every: 0.1, jitter: 0.008, notes: [1.2, 0.9, 1, 0.9] },
    },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 1.5,
      from: 1500,
      to: 800,
      gain: 0.42,
      seconds: 0.05,
      at: 0.2,
      repeat: { count: 4, every: 0.4 },
    },
  ],
  campfire: [
    { source: 'noise', filter: 'lowpass', from: 420, to: 340, gain: 0.2, seconds: 2.6, attack: 0.5 },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 2700,
      to: 1800,
      gain: 0.32,
      seconds: 0.025,
      at: 0.1,
      repeat: { count: 24, every: 0.11, jitter: 0.09, notes: UNEVEN },
    },
  ],
  gulp: [
    {
      source: 'sine',
      from: 240,
      to: 120,
      gain: 0.35,
      seconds: 0.11,
      repeat: { count: 3, every: 0.24, notes: [1, 1.1, 1.2] },
    },
  ],
}
