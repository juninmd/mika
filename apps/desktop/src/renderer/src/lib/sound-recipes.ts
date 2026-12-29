import type { SoundId } from './emote-sounds'
import { BRAZIL_SOUNDS } from './sound-recipes-brazil'
import { DAILY_SOUNDS } from './sound-recipes-daily'
import { FESTIVE_SOUNDS } from './sound-recipes-festive'
import { GAME_SOUND_RECIPES } from './sound-recipes-games'
import { HOME_SOUNDS } from './sound-recipes-home'
import { MIDNIGHT_SOUNDS } from './sound-recipes-midnight'
import { PROP_SOUNDS } from './sound-recipes-props'

type Wave = 'sine' | 'triangle' | 'square' | 'sawtooth'

export interface SoundLayer {
  /** Noise shaped by a filter, or a plain wave. */
  source: 'noise' | Wave
  /** Pitch of the wave, or centre of the noise's filter (Hz): glides between the two. */
  from: number
  to: number
  filter?: 'lowpass' | 'bandpass' | 'highpass'
  q?: number
  gain: number
  seconds: number
  /** Seconds after the sound starts. */
  at?: number
  /** Seconds to full volume: near zero is a hit, longer is a swell. */
  attack?: number
  /** Plays the layer again: `every` seconds, loosened by `jitter`; `notes` multiplies the pitch in turn. */
  repeat?: { count: number; every: number; jitter?: number; notes?: readonly number[] }
}

/** Pitch spread for repeats that should never sound like a tune: shards, bubbles, crackles. */
const SCATTER = [1, 1.37, 0.82, 1.61, 1.12, 0.71, 1.9, 1.24] as const

const wetSplat = (size: number): SoundLayer[] => [
  { source: 'noise', filter: 'lowpass', from: 2400 / size, to: 220 / size, gain: 0.9, seconds: 0.24 * size },
  { source: 'sine', from: 170 / size, to: 45, gain: 0.85, seconds: 0.2 * size },
  {
    source: 'noise',
    filter: 'bandpass',
    q: 3,
    from: 1300,
    to: 500,
    gain: 0.3,
    seconds: 0.07,
    at: 0.08,
    repeat: { count: 5, every: 0.06, jitter: 0.05, notes: SCATTER },
  },
]

const drips = (count: number, at: number): SoundLayer => ({
  source: 'sine',
  from: 420,
  to: 980,
  gain: 0.14,
  seconds: 0.07,
  at,
  repeat: { count, every: 0.17, jitter: 0.12, notes: SCATTER },
})

const crackle = (count: number, every: number, gain: number, at = 0): SoundLayer => ({
  source: 'noise',
  filter: 'bandpass',
  q: 2,
  from: 3200,
  to: 2200,
  gain,
  seconds: 0.03,
  at,
  repeat: { count, every, jitter: every, notes: SCATTER },
})

const thump = (from: number, seconds: number, gain: number): SoundLayer => ({
  source: 'sine',
  from,
  to: 36,
  gain,
  seconds,
})

/** Everything is synthesized: nothing to license, download or decode. */
export const SOUND_RECIPES: Record<SoundId, readonly SoundLayer[]> = {
  ...PROP_SOUNDS,
  ...FESTIVE_SOUNDS,
  ...BRAZIL_SOUNDS,
  ...DAILY_SOUNDS,
  ...HOME_SOUNDS,
  ...MIDNIGHT_SOUNDS,
  ...GAME_SOUND_RECIPES,
  tomato: [...wetSplat(1), drips(4, 0.45)],
  cream: [...wetSplat(1.5), drips(2, 0.7)],
  paint: [
    ...wetSplat(1.15),
    { source: 'noise', filter: 'lowpass', from: 1800, to: 260, gain: 0.5, seconds: 0.2, at: 0.16 },
    { source: 'noise', filter: 'lowpass', from: 2100, to: 300, gain: 0.4, seconds: 0.18, at: 0.3 },
    drips(5, 0.55),
  ],
  water: [
    { source: 'noise', filter: 'bandpass', q: 0.8, from: 2600, to: 420, gain: 0.95, seconds: 0.5 },
    thump(150, 0.16, 0.5),
    drips(8, 0.2),
  ],
  snow: [
    { source: 'noise', filter: 'bandpass', q: 0.7, from: 2600, to: 700, gain: 0.9, seconds: 0.2 },
    thump(130, 0.12, 0.5),
    crackle(9, 0.04, 0.22, 0.08),
  ],
  glass: [
    thump(140, 0.22, 0.9),
    { source: 'noise', filter: 'highpass', from: 2600, to: 4200, gain: 0.9, seconds: 0.12 },
    crackle(8, 0.035, 0.35, 0.05),
    {
      source: 'triangle',
      from: 3100,
      to: 3000,
      gain: 0.16,
      seconds: 0.3,
      at: 0.5,
      repeat: { count: 16, every: 0.055, jitter: 0.05, notes: SCATTER },
    },
  ],
  energy: [
    { source: 'noise', filter: 'bandpass', q: 0.8, from: 3600, to: 260, gain: 0.7, seconds: 0.9 },
    thump(210, 0.8, 0.95),
    { source: 'sawtooth', from: 880, to: 110, gain: 0.12, seconds: 0.5 },
  ],
  fire: [
    { source: 'noise', filter: 'lowpass', from: 1300, to: 90, gain: 1, seconds: 1.2 },
    thump(120, 0.7, 0.95),
    crackle(12, 0.08, 0.2, 0.3),
  ],
  lightning: [
    { source: 'noise', filter: 'highpass', from: 1800, to: 900, gain: 1, seconds: 0.14 },
    crackle(6, 0.04, 0.5, 0.05),
    { source: 'noise', filter: 'lowpass', from: 420, to: 55, gain: 0.95, seconds: 2.1, at: 0.12, attack: 0.08 },
  ],
  cards: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 1.4,
      from: 3400,
      to: 1700,
      gain: 0.5,
      seconds: 0.05,
      repeat: { count: 10, every: 0.045, jitter: 0.02, notes: [1, 1.1, 0.95, 1.2] },
    },
  ],
  confetti: [
    thump(420, 0.12, 0.9),
    { source: 'noise', filter: 'bandpass', q: 0.8, from: 2300, to: 900, gain: 0.7, seconds: 0.16 },
    crackle(12, 0.07, 0.1, 0.18),
  ],
  kiss: [
    { source: 'noise', filter: 'bandpass', q: 4, from: 1500, to: 2900, gain: 0.55, seconds: 0.07 },
    { source: 'sine', from: 520, to: 1250, gain: 0.45, seconds: 0.09, at: 0.03 },
  ],
  hearts: [
    { source: 'triangle', from: 880, to: 880, gain: 0.2, seconds: 0.5, at: 0.14 },
    { source: 'triangle', from: 1108.7, to: 1108.7, gain: 0.2, seconds: 0.6, at: 0.26 },
  ],
  sparkle: [
    {
      source: 'triangle',
      from: 1568,
      to: 1568,
      gain: 0.2,
      seconds: 0.45,
      repeat: { count: 6, every: 0.065, notes: [1, 1.26, 1.5, 2, 2.52, 3] },
    },
  ],
  petals: [
    { source: 'noise', filter: 'bandpass', q: 0.9, from: 1700, to: 800, gain: 0.2, seconds: 1.1, attack: 0.35 },
    { source: 'triangle', from: 987.8, to: 987.8, gain: 0.12, seconds: 0.8, at: 0.1 },
  ],
  coins: [
    {
      source: 'triangle',
      from: 2093,
      to: 2093,
      gain: 0.22,
      seconds: 0.28,
      repeat: { count: 12, every: 0.07, jitter: 0.05, notes: [1, 1.34, 1.12, 1.5, 1.26] },
    },
  ],
  popcorn: [
    thump(260, 0.12, 0.6),
    {
      source: 'sine',
      from: 300,
      to: 840,
      gain: 0.3,
      seconds: 0.045,
      repeat: { count: 16, every: 0.055, jitter: 0.05, notes: SCATTER },
    },
  ],
  seeds: [
    {
      source: 'triangle',
      from: 1500,
      to: 1100,
      gain: 0.3,
      seconds: 0.035,
      repeat: { count: 9, every: 0.05, jitter: 0.04, notes: SCATTER },
    },
  ],
  flash: [{ source: 'noise', filter: 'highpass', from: 3200, to: 5200, gain: 0.16, seconds: 0.35 }],
  slash: [
    { source: 'noise', filter: 'bandpass', q: 1, from: 5200, to: 500, gain: 0.85, seconds: 0.38 },
    { source: 'sawtooth', from: 620, to: 90, gain: 0.2, seconds: 0.4 },
    { source: 'triangle', from: 3300, to: 3280, gain: 0.12, seconds: 0.8, at: 0.05 },
  ],
  whoosh: [{ source: 'noise', filter: 'bandpass', q: 1.2, from: 380, to: 1900, gain: 0.5, seconds: 0.3, attack: 0.16 }],
  clink: [
    { source: 'triangle', from: 2637, to: 2630, gain: 0.3, seconds: 1.1 },
    { source: 'sine', from: 4210, to: 4205, gain: 0.18, seconds: 0.8 },
    { source: 'sine', from: 6310, to: 6300, gain: 0.08, seconds: 0.4 },
  ],
  'level-up': [
    {
      source: 'square',
      from: 523.25,
      to: 523.25,
      gain: 0.12,
      seconds: 0.2,
      repeat: { count: 4, every: 0.09, notes: [1, 1.26, 1.498, 2] },
    },
    { source: 'triangle', from: 1046.5, to: 1046.5, gain: 0.26, seconds: 1, at: 0.36 },
    { source: 'triangle', from: 1568, to: 1568, gain: 0.18, seconds: 1, at: 0.36 },
  ],
  rain: [
    { source: 'noise', filter: 'highpass', from: 2400, to: 2400, gain: 0.12, seconds: 4.4, attack: 0.7 },
    {
      source: 'sine',
      from: 900,
      to: 1500,
      gain: 0.05,
      seconds: 0.05,
      at: 0.4,
      repeat: { count: 18, every: 0.2, jitter: 0.18, notes: SCATTER },
    },
  ],
  fizz: [
    { source: 'noise', filter: 'highpass', from: 4800, to: 4200, gain: 0.1, seconds: 3.4, attack: 0.25 },
    crackle(40, 0.08, 0.13),
  ],
  bubbles: [
    {
      source: 'sine',
      from: 520,
      to: 1050,
      gain: 0.16,
      seconds: 0.09,
      repeat: { count: 6, every: 0.11, jitter: 0.08, notes: SCATTER },
    },
  ],
  flip: [
    { source: 'triangle', from: 2489, to: 2489, gain: 0.26, seconds: 0.5 },
    { source: 'sine', from: 5274, to: 5274, gain: 0.12, seconds: 0.6 },
  ],
  shimmer: [
    {
      source: 'sine',
      from: 784,
      to: 790,
      gain: 0.12,
      seconds: 1.1,
      attack: 0.3,
      repeat: { count: 5, every: 0.2, notes: [1, 1.5, 2, 2.52, 3] },
    },
  ],
}
