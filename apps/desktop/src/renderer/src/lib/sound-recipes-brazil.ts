import type { SoundId } from './emote-sounds'
import type { SoundLayer } from './sound-recipes'

type BrazilSound = Extract<
  SoundId,
  'rustle' | 'stir' | 'forro' | 'church-bell' | 'drill' | 'kick' | 'wind' | 'berimbau'
>

/** A third of the 7.4 s dances: four beats, on her skips. */
const BEAT = 7.4 / 12
const SIXTEENTH = BEAT / 4

const reed = (source: 'square' | 'sawtooth', from: number, gain: number): SoundLayer => ({
  source,
  from,
  to: from,
  gain,
  seconds: BEAT / 2,
  attack: 0.03,
  repeat: { count: 8, every: BEAT / 2, notes: [1, 1.26, 1.5, 1.78, 1.68, 1.5, 1.26, 1.12] },
})

const bell = (from: number, gain: number, seconds: number): SoundLayer => ({
  source: 'sine',
  from,
  to: from * 0.997,
  gain,
  seconds,
  repeat: { count: 2, every: 1.5 },
})

/** What the Brazilian emotes sound like. */
export const BRAZIL_SOUNDS: Record<BrazilSound, readonly SoundLayer[]> = {
  rustle: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 1.2,
      from: 4200,
      to: 2600,
      gain: 0.22,
      seconds: 0.07,
      repeat: { count: 9, every: 0.09, jitter: 0.05, notes: [1, 1.3, 0.8, 1.15] },
    },
  ],
  stir: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 2.5,
      from: 700,
      to: 1100,
      gain: 0.22,
      seconds: 0.2,
      attack: 0.08,
      repeat: { count: 3, every: 0.27, notes: [1, 0.85, 1.1] },
    },
  ],
  // Accordion, triangle and zabumba: the trio of the forró.
  forro: [
    reed('square', 392, 0.05),
    reed('sawtooth', 395, 0.05),
    { source: 'sine', from: 120, to: 52, gain: 0.6, seconds: 0.2, repeat: { count: 4, every: BEAT } },
    {
      source: 'sine',
      from: 104,
      to: 60,
      gain: 0.4,
      seconds: 0.14,
      at: SIXTEENTH * 3,
      repeat: { count: 4, every: BEAT },
    },
    {
      source: 'triangle',
      from: 4186,
      to: 4180,
      gain: 0.07,
      seconds: 0.07,
      repeat: { count: 16, every: SIXTEENTH, notes: [1, 1, 1.02, 1] },
    },
  ],
  'church-bell': [bell(262, 0.26, 2.2), bell(526, 0.16, 1.7), bell(628, 0.12, 1.3), bell(1052, 0.06, 0.8)],
  drill: [
    {
      source: 'sawtooth',
      from: 2300,
      to: 3100,
      gain: 0.05,
      seconds: 0.95,
      attack: 0.15,
      repeat: { count: 2, every: 1.15, notes: [1, 1.12] },
    },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 8,
      from: 5200,
      to: 6800,
      gain: 0.18,
      seconds: 0.95,
      attack: 0.15,
      repeat: { count: 2, every: 1.15, notes: [1, 1.12] },
    },
  ],
  kick: [
    { source: 'sine', from: 210, to: 75, gain: 0.6, seconds: 0.11 },
    { source: 'noise', filter: 'bandpass', q: 1.2, from: 1500, to: 600, gain: 0.35, seconds: 0.04 },
  ],
  wind: [
    { source: 'noise', filter: 'bandpass', q: 1.4, from: 420, to: 900, gain: 0.26, seconds: 2.2, attack: 0.9 },
    { source: 'noise', filter: 'bandpass', q: 1.4, from: 800, to: 380, gain: 0.24, seconds: 2.4, at: 1.7, attack: 0.8 },
  ],
  // Three strokes a second, as she strikes: buzz, low, high.
  berimbau: [
    {
      source: 'triangle',
      from: 196,
      to: 194,
      gain: 0.42,
      seconds: 0.5,
      repeat: { count: 9, every: 1 / 3, notes: [1, 1, 1.12] },
    },
    {
      source: 'sawtooth',
      from: 392,
      to: 388,
      gain: 0.06,
      seconds: 0.3,
      repeat: { count: 9, every: 1 / 3, notes: [1, 1, 1.12] },
    },
    {
      source: 'noise',
      filter: 'highpass',
      from: 5200,
      to: 4600,
      gain: 0.16,
      seconds: 0.08,
      repeat: { count: 9, every: 1 / 3 },
    },
  ],
}
