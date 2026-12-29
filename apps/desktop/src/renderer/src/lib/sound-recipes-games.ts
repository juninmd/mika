import type { SoundLayer } from './sound-recipes'

/** Sounds only the games make; the rest of each scene borrows from the other emotes. */
export const GAME_SOUND_IDS = [
  'gunfire',
  'gunshot',
  'reload',
  'clang',
  'punch',
  'blast',
  'jump',
  'coin',
  'dig',
  'engine',
  'skid',
  'siren',
  'laser',
  'roar',
  'crowd',
  'whistle',
  'gallop',
  'riff',
  'fanfare',
] as const
export type GameSoundId = (typeof GAME_SOUND_IDS)[number]

const shot = (gain: number, repeat?: SoundLayer['repeat']): SoundLayer[] => [
  { source: 'noise', filter: 'lowpass', from: 5200, to: 380, gain, seconds: 0.13, repeat },
  { source: 'sine', from: 180, to: 48, gain, seconds: 0.1, repeat },
]

/** One note after the other on a console's sound chip. */
const chip = (from: number, notes: readonly number[], every: number, gain = 0.28): SoundLayer => ({
  source: 'square',
  from,
  to: from,
  gain,
  seconds: every * 0.92,
  repeat: { count: notes.length, every, notes },
})

const chord = (from: number, at: number): SoundLayer[] =>
  [1, 1.25, 1.5].map((note) => ({ source: 'square', from: from * note, to: from * note, gain: 0.13, seconds: 0.5, at }))

const motor = (from: number, to: number, gain: number): SoundLayer => ({
  source: 'sawtooth',
  from,
  to,
  gain,
  seconds: 1.7,
  attack: 0.25,
})

export const GAME_SOUND_RECIPES: Record<GameSoundId, readonly SoundLayer[]> = {
  gunfire: shot(0.3, { count: 5, every: 0.15, notes: [1, 0.94, 1.05, 0.97, 1.02] }),
  gunshot: [...shot(0.8), { source: 'noise', filter: 'bandpass', q: 0.8, from: 900, to: 260, gain: 0.2, seconds: 0.5 }],
  reload: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 5,
      from: 2600,
      to: 1700,
      gain: 0.75,
      seconds: 0.05,
      repeat: { count: 3, every: 0.17, notes: [1, 0.72, 1.3] },
    },
  ],
  clang: [
    { source: 'noise', filter: 'highpass', from: 4200, to: 6000, gain: 0.55, seconds: 0.06 },
    { source: 'triangle', from: 1870, to: 1850, gain: 0.44, seconds: 0.45 },
    { source: 'triangle', from: 2790, to: 2760, gain: 0.29, seconds: 0.32 },
  ],
  punch: [
    { source: 'sine', from: 190, to: 55, gain: 0.98, seconds: 0.14 },
    { source: 'noise', filter: 'lowpass', from: 1900, to: 300, gain: 0.63, seconds: 0.08 },
  ],
  blast: [
    { source: 'noise', filter: 'lowpass', from: 1500, to: 70, gain: 0.7, seconds: 0.95 },
    { source: 'sine', from: 110, to: 32, gain: 0.7, seconds: 0.6 },
  ],
  jump: [{ source: 'square', from: 260, to: 760, gain: 0.54, seconds: 0.2 }],
  coin: [
    { source: 'square', from: 988, to: 988, gain: 0.32, seconds: 0.08 },
    { source: 'square', from: 1319, to: 1319, gain: 0.32, seconds: 0.4, at: 0.08 },
  ],
  dig: [
    { source: 'noise', filter: 'bandpass', q: 1.6, from: 1100, to: 420, gain: 0.96, seconds: 0.09 },
    { source: 'triangle', from: 310, to: 120, gain: 0.7, seconds: 0.08 },
  ],
  engine: [
    motor(58, 128, 0.28),
    motor(87, 193, 0.14),
    { source: 'noise', filter: 'lowpass', from: 260, to: 620, gain: 0.31, seconds: 1.7, attack: 0.25 },
  ],
  skid: [
    { source: 'noise', filter: 'bandpass', q: 9, from: 1500, to: 1050, gain: 0.9, seconds: 0.55, attack: 0.06 },
    { source: 'noise', filter: 'bandpass', q: 9, from: 2250, to: 1700, gain: 0.54, seconds: 0.5, attack: 0.06 },
  ],
  siren: [
    {
      source: 'triangle',
      from: 640,
      to: 980,
      gain: 0.25,
      seconds: 0.42,
      attack: 0.05,
      repeat: { count: 3, every: 0.8 },
    },
    {
      source: 'triangle',
      from: 980,
      to: 640,
      gain: 0.25,
      seconds: 0.4,
      at: 0.4,
      attack: 0.05,
      repeat: { count: 3, every: 0.8 },
    },
  ],
  laser: [{ source: 'sawtooth', from: 1900, to: 210, gain: 0.31, seconds: 0.19, repeat: { count: 3, every: 0.2 } }],
  roar: [
    { source: 'sawtooth', from: 135, to: 62, gain: 0.26, seconds: 0.9, attack: 0.12 },
    { source: 'noise', filter: 'bandpass', q: 1.5, from: 520, to: 230, gain: 0.5, seconds: 0.9, attack: 0.12 },
  ],
  crowd: [
    { source: 'noise', filter: 'bandpass', q: 0.9, from: 850, to: 1250, gain: 0.32, seconds: 1.5, attack: 0.3 },
    { source: 'noise', filter: 'bandpass', q: 2.2, from: 1900, to: 2300, gain: 0.14, seconds: 1.3, attack: 0.4 },
  ],
  whistle: [
    { source: 'triangle', from: 2350, to: 2380, gain: 0.26, seconds: 0.12, repeat: { count: 2, every: 0.17 } },
    { source: 'triangle', from: 2350, to: 2300, gain: 0.26, seconds: 0.4, at: 0.34 },
  ],
  gallop: [
    {
      source: 'noise',
      filter: 'bandpass',
      q: 3,
      from: 720,
      to: 380,
      gain: 0.7,
      seconds: 0.06,
      repeat: { count: 9, every: 0.14, notes: [1, 1.2, 0.8] },
    },
  ],
  riff: [0, 1].map((octave) => ({
    source: 'sawtooth',
    from: 165 * (octave + 1),
    to: 164 * (octave + 1),
    gain: 0.17,
    seconds: 0.2,
    repeat: { count: 8, every: 0.22, notes: [1, 1, 1.19, 1, 1.33, 1.19, 1, 0.89] },
  })),
  fanfare: [chip(523, [1, 1, 1, 1.33], 0.11), ...chord(698, 0.46)],
}
