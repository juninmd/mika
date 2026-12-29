import type { HomeSound } from './emote-sounds-home'
import type { SoundLayer } from './sound-recipes'

const LOOSE = [1, 1.18, 0.86, 1.32, 1.08] as const

const air = (from: number, to: number, gain: number, seconds: number, at = 0, attack = seconds * 0.4): SoundLayer => ({
  source: 'noise',
  filter: 'bandpass',
  q: 0.9,
  from,
  to,
  gain,
  seconds,
  at,
  attack,
})
const knock = (from: number, to: number, gain: number, seconds: number, at = 0): SoundLayer => ({
  source: 'sine',
  from,
  to,
  gain,
  seconds,
  at,
})

/** The weather outside and the rooms inside. */
export const HOME_SOUNDS: Record<HomeSound, readonly SoundLayer[]> = {
  teeth: [
    {
      source: 'triangle',
      from: 2100,
      to: 1700,
      gain: 0.3,
      seconds: 0.03,
      repeat: { count: 12, every: 0.075, jitter: 0.015, notes: LOOSE },
    },
  ],
  gust: [air(320, 900, 0.34, 1.6, 0, 0.7), air(900, 480, 0.24, 1.5, 0.6, 0.4)],
  'umbrella-snap': [
    { source: 'noise', filter: 'bandpass', q: 0.9, from: 1700, to: 420, gain: 0.8, seconds: 0.14 },
    knock(190, 80, 0.6, 0.14),
    air(700, 1500, 0.3, 0.3, 0.1, 0.05),
  ],
  'snow-pat': [
    { source: 'noise', filter: 'bandpass', q: 0.9, from: 1500, to: 600, gain: 0.8, seconds: 0.14, attack: 0.015 },
    knock(150, 70, 0.6, 0.12),
  ],
  birds: [
    {
      source: 'sine',
      from: 3100,
      to: 4300,
      gain: 0.1,
      seconds: 0.09,
      attack: 0.02,
      repeat: { count: 9, every: 0.21, jitter: 0.09, notes: [1, 1.1, 0.92, 1.2] },
    },
    {
      source: 'sine',
      from: 2700,
      to: 2300,
      gain: 0.08,
      seconds: 0.13,
      at: 0.5,
      attack: 0.03,
      repeat: { count: 4, every: 0.47, jitter: 0.1, notes: [1, 1.15] },
    },
  ],
  yawn: [
    { source: 'triangle', from: 390, to: 560, gain: 0.1, seconds: 0.6, attack: 0.3 },
    { source: 'triangle', from: 560, to: 300, gain: 0.12, seconds: 0.9, at: 0.4, attack: 0.15 },
    air(1100, 700, 0.1, 1.2, 0.1),
  ],
  snore: [
    air(330, 520, 0.2, 0.85, 0, 0.5),
    { source: 'sine', from: 980, to: 620, gain: 0.05, seconds: 0.7, at: 0.8, attack: 0.15 },
    air(1500, 900, 0.07, 0.7, 0.8, 0.15),
  ],
  thud: [
    knock(170, 55, 0.95, 0.2),
    { source: 'noise', filter: 'lowpass', from: 1500, to: 260, gain: 0.5, seconds: 0.09 },
  ],
  pencil: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 2,
      from: 3300,
      to: 4300,
      gain: 0.16,
      seconds: 0.085,
      attack: 0.025,
      repeat: { count: 9, every: 0.105, jitter: 0.03, notes: LOOSE },
    },
  ],
  idea: [
    { source: 'sine', from: 1047, to: 1045, gain: 0.2, seconds: 0.3 },
    { source: 'sine', from: 1568, to: 1565, gain: 0.22, seconds: 0.9, at: 0.1 },
    { source: 'sine', from: 3136, to: 3130, gain: 0.07, seconds: 0.7, at: 0.1 },
  ],
  'fridge-open': [
    { source: 'noise', filter: 'bandpass', q: 1.6, from: 500, to: 1500, gain: 0.5, seconds: 0.12, attack: 0.03 },
    knock(120, 70, 0.4, 0.12),
    { source: 'triangle', from: 120, to: 119, gain: 0.09, seconds: 2.4, at: 0.2, attack: 0.4 },
    air(2400, 1700, 0.07, 1.4, 0.15, 0.4),
  ],
  'fridge-shut': [
    knock(140, 52, 0.95, 0.2),
    { source: 'noise', filter: 'lowpass', from: 900, to: 220, gain: 0.5, seconds: 0.12 },
    {
      source: 'triangle',
      from: 2300,
      to: 2280,
      gain: 0.06,
      seconds: 0.12,
      at: 0.05,
      repeat: { count: 3, every: 0.07, notes: LOOSE },
    },
  ],
}
