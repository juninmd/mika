import type { DailySound } from './emote-sounds-daily'
import type { SoundLayer } from './sound-recipes'

const LOOSE = [1, 1.16, 0.88, 1.3, 1.05] as const

const tone = (from: number, gain: number, seconds: number, at = 0): SoundLayer => ({
  source: 'sine',
  from,
  to: from * 0.997,
  gain,
  seconds,
  at,
})

/** A motor: its hum, the octave above it and the air it moves. */
const motor = (hum: number, air: number, seconds: number): SoundLayer[] => [
  { source: 'sawtooth', from: hum * 0.7, to: hum, gain: 0.07, seconds, attack: 0.25 },
  { source: 'triangle', from: hum * 1.4, to: hum * 2, gain: 0.08, seconds, attack: 0.25 },
  { source: 'noise', filter: 'bandpass', q: 0.8, from: air * 0.7, to: air, gain: 0.2, seconds, attack: 0.3 },
]

/** The same stroke again and again: bristles, a broom, a cloth. */
const strokes = (pitch: number, count: number, every: number, gain: number): SoundLayer => ({
  source: 'noise',
  filter: 'bandpass',
  q: 1.4,
  from: pitch,
  to: pitch * 1.35,
  gain,
  seconds: every * 0.75,
  attack: every * 0.25,
  repeat: { count, every, notes: LOOSE },
})

/** What everyday life sounds like. */
export const DAILY_SOUNDS: Record<DailySound, readonly SoundLayer[]> = {
  alarm: [
    {
      source: 'square',
      from: 1976,
      to: 1970,
      gain: 0.05,
      seconds: 0.05,
      repeat: { count: 24, every: 0.07, notes: [1, 1.12] },
    },
    {
      source: 'triangle',
      from: 2637,
      to: 2630,
      gain: 0.12,
      seconds: 0.06,
      repeat: { count: 24, every: 0.07, notes: [1, 1.06] },
    },
  ],
  'shower-water': [
    { source: 'noise', filter: 'highpass', from: 2300, to: 2600, gain: 0.16, seconds: 3.4, attack: 0.4 },
    {
      source: 'sine',
      from: 900,
      to: 1500,
      gain: 0.05,
      seconds: 0.05,
      repeat: { count: 34, every: 0.095, jitter: 0.08, notes: LOOSE },
    },
  ],
  scrub: [strokes(3400, 8, 0.16, 0.2)],
  comb: [strokes(5200, 1, 0.5, 0.16)],
  dryer: motor(210, 2400, 3.2),
  vacuum: motor(130, 1300, 3.4),
  spritz: [
    { source: 'noise', filter: 'highpass', from: 5200, to: 3600, gain: 0.34, seconds: 0.22, attack: 0.02 },
    { source: 'noise', filter: 'bandpass', q: 3, from: 2200, to: 1500, gain: 0.25, seconds: 0.03 },
  ],
  'toaster-ding': [
    { source: 'noise', filter: 'bandpass', q: 2, from: 1500, to: 700, gain: 0.45, seconds: 0.05 },
    tone(2093, 0.2, 0.9, 0.04),
    tone(4190, 0.07, 0.6, 0.04),
  ],
  broom: [strokes(1700, 4, 0.72, 0.22)],
  dishes: [
    strokes(1500, 6, 0.24, 0.14),
    {
      source: 'triangle',
      from: 2500,
      to: 2470,
      gain: 0.08,
      seconds: 0.16,
      at: 0.3,
      repeat: { count: 3, every: 0.5, jitter: 0.1, notes: [1, 1.34, 1.12] },
    },
  ],
  steam: [{ source: 'noise', filter: 'highpass', from: 3000, to: 4600, gain: 0.24, seconds: 0.7, attack: 0.05 }],
  squeak: [
    {
      source: 'sine',
      from: 900,
      to: 1500,
      gain: 0.1,
      seconds: 0.15,
      attack: 0.04,
      repeat: { count: 3, every: 0.26, notes: [1, 1.2, 0.92] },
    },
  ],
  sizzle: [
    { source: 'noise', filter: 'highpass', from: 4200, to: 5200, gain: 0.13, seconds: 1.5, attack: 0.1 },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 3200,
      to: 2600,
      gain: 0.2,
      seconds: 0.025,
      repeat: { count: 16, every: 0.085, jitter: 0.08, notes: LOOSE },
    },
  ],
  chop: [
    { source: 'noise', filter: 'bandpass', q: 1.6, from: 1300, to: 650, gain: 1, seconds: 0.09 },
    { source: 'sine', from: 230, to: 120, gain: 0.8, seconds: 0.12 },
  ],
  'door-bell': [tone(659, 0.26, 0.8), tone(1318, 0.07, 0.5), tone(523, 0.26, 1.1, 0.42), tone(1046, 0.07, 0.7, 0.42)],
  taps: [
    {
      source: 'sine',
      from: 1500,
      to: 1100,
      gain: 0.12,
      seconds: 0.035,
      repeat: { count: 5, every: 0.19, jitter: 0.05, notes: [1, 1.12, 1.26, 1, 1.5] },
    },
  ],
  whistle: [
    { source: 'sine', from: 1500, to: 2700, gain: 0.16, seconds: 0.2, attack: 0.03 },
    { source: 'sine', from: 2700, to: 1700, gain: 0.16, seconds: 0.34, at: 0.22, attack: 0.03 },
  ],
  brakes: [
    { source: 'noise', filter: 'bandpass', q: 6, from: 1900, to: 900, gain: 0.3, seconds: 0.55, attack: 0.08 },
    { source: 'noise', filter: 'lowpass', from: 900, to: 160, gain: 0.25, seconds: 0.7, attack: 0.1 },
  ],
  horn: [
    { source: 'square', from: 440, to: 440, gain: 0.08, seconds: 0.14, attack: 0.01, repeat: { count: 2, every: 0.2 } },
    { source: 'square', from: 554, to: 554, gain: 0.07, seconds: 0.14, attack: 0.01, repeat: { count: 2, every: 0.2 } },
  ],
  engine: [
    { source: 'sawtooth', from: 62, to: 96, gain: 0.13, seconds: 2.4, attack: 0.3 },
    { source: 'noise', filter: 'lowpass', from: 260, to: 420, gain: 0.3, seconds: 2.4, attack: 0.3 },
  ],
  ringtone: [
    {
      source: 'sine',
      from: 784,
      to: 784,
      gain: 0.16,
      seconds: 0.12,
      repeat: { count: 8, every: 0.13, notes: [1, 1.26, 1.5, 1.26] },
    },
  ],
  jet: [
    { source: 'noise', filter: 'bandpass', q: 0.7, from: 380, to: 1500, gain: 0.5, seconds: 1.5, attack: 0.6 },
    { source: 'sawtooth', from: 180, to: 520, gain: 0.05, seconds: 1.5, attack: 0.6 },
    { source: 'noise', filter: 'lowpass', from: 220, to: 120, gain: 0.5, seconds: 1.6, attack: 0.4 },
  ],
  'tummy-growl': [
    {
      source: 'sawtooth',
      from: 74,
      to: 118,
      gain: 0.16,
      seconds: 0.13,
      attack: 0.03,
      repeat: { count: 7, every: 0.12, jitter: 0.04, notes: [1, 1.3, 0.85, 1.5, 1.1, 0.8] },
    },
    { source: 'noise', filter: 'lowpass', from: 240, to: 380, gain: 0.35, seconds: 0.85, attack: 0.15 },
  ],
  sneeze: [
    { source: 'noise', filter: 'bandpass', q: 1.2, from: 900, to: 1900, gain: 0.1, seconds: 0.35, attack: 0.25 },
    {
      source: 'noise',
      filter: 'bandpass',
      q: 0.8,
      from: 3800,
      to: 1100,
      gain: 0.55,
      seconds: 0.3,
      at: 0.42,
      attack: 0.01,
    },
    { source: 'triangle', from: 820, to: 420, gain: 0.12, seconds: 0.2, at: 0.42 },
  ],
  clank: [
    { source: 'triangle', from: 620, to: 600, gain: 0.6, seconds: 0.3 },
    { source: 'triangle', from: 1490, to: 1470, gain: 0.35, seconds: 0.22 },
    { source: 'noise', filter: 'bandpass', q: 2, from: 2200, to: 1200, gain: 0.2, seconds: 0.03 },
  ],
  'rope-pass': [
    { source: 'noise', filter: 'bandpass', q: 1.6, from: 700, to: 1900, gain: 0.24, seconds: 0.16, attack: 0.07 },
    { source: 'noise', filter: 'bandpass', q: 2, from: 1300, to: 800, gain: 0.25, seconds: 0.03, at: 0.13 },
    { source: 'sine', from: 130, to: 60, gain: 0.3, seconds: 0.08, at: 0.24 },
  ],
  brush: [strokes(2600, 3, 0.2, 0.13)],
  meow: [
    { source: 'sawtooth', from: 520, to: 860, gain: 0.05, seconds: 0.22, attack: 0.06 },
    { source: 'sawtooth', from: 860, to: 480, gain: 0.05, seconds: 0.34, at: 0.2, attack: 0.03 },
    { source: 'sine', from: 860, to: 480, gain: 0.08, seconds: 0.34, at: 0.2, attack: 0.03 },
  ],
  purr: [
    {
      source: 'noise',
      filter: 'lowpass',
      from: 190,
      to: 150,
      gain: 0.7,
      seconds: 0.04,
      repeat: { count: 52, every: 0.042, notes: [1, 1.12] },
    },
  ],
  needles: [
    {
      source: 'triangle',
      from: 3000,
      to: 2700,
      gain: 0.2,
      seconds: 0.05,
      repeat: { count: 12, every: 0.2, jitter: 0.03, notes: LOOSE },
    },
  ],
}
