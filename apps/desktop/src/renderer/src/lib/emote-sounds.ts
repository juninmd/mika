import type { VrmBodyAction } from '@mika/sdk/contracts'
import { clamp01 } from '@mika/sdk/utils/clamp'
import { DAILY_EMOTE_SOUNDS, type DailySound } from './emote-sounds-daily'
import { HOME_EMOTE_SOUNDS, type HomeSound } from './emote-sounds-home'
import { GAME_SOUNDS } from './game-sounds'
import type { ScreenHitId } from './screen-burst'
import type { GameSoundId } from './sound-recipes-games'

/** Sounds of the emotes themselves. What lands on the screen brings its own, named after the burst. */
export type EmoteSoundId =
  | 'whoosh'
  | 'clink'
  | 'level-up'
  | 'rain'
  | 'fizz'
  | 'bubbles'
  | 'flip'
  | 'shimmer'
  | 'slurp'
  | 'crunch'
  | 'pop'
  | 'puff'
  | 'arcade'
  | 'click'
  | 'twang'
  | 'rattle'
  | 'saber'
  | 'snap'
  | 'pour'
  | 'sleigh'
  | 'beep'
  | 'pandeiro'
  | 'campfire'
  | 'spooky'
  | 'gulp'
  | 'rustle'
  | 'stir'
  | 'forro'
  | 'church-bell'
  | 'drill'
  | 'kick'
  | 'wind'
  | 'berimbau'
  | DailySound
  | HomeSound
  | GameSoundId
export type SoundId = EmoteSoundId | ScreenHitId

export interface SoundCue {
  /** Progress of the emote (0..1). */
  at: number
  id: EmoteSoundId
}

export const EMOTE_SOUNDS: Partial<Record<VrmBodyAction, readonly SoundCue[]>> = {
  'throw-tomato': [{ at: 0.4, id: 'whoosh' }],
  snowball: [{ at: 0.49, id: 'whoosh' }],
  pie: [{ at: 0.5, id: 'whoosh' }],
  'water-balloon': [{ at: 0.5, id: 'whoosh' }],
  'paint-splash': [{ at: 0.5, id: 'whoosh' }],
  'glass-punch': [{ at: 0.42, id: 'whoosh' }],
  'energy-blast': [{ at: 0.16, id: 'shimmer' }],
  fireball: [{ at: 0.49, id: 'whoosh' }],
  'soap-bubbles': [
    { at: 0.2, id: 'bubbles' },
    { at: 0.42, id: 'bubbles' },
    { at: 0.64, id: 'bubbles' },
  ],
  sparkler: [{ at: 0.12, id: 'fizz' }],
  balloons: [{ at: 0.56, id: 'whoosh' }],
  toast: [{ at: 0.36, id: 'clink' }],
  'magic-wand': [{ at: 0.14, id: 'shimmer' }],
  'crystal-ball': [{ at: 0.18, id: 'shimmer' }],
  'coin-flip': [{ at: 0.34, id: 'flip' }],
  'level-up': [{ at: 0.36, id: 'level-up' }],
  umbrella: [{ at: 0.08, id: 'rain' }],
  ramen: [
    { at: 0.38, id: 'slurp' },
    { at: 0.7, id: 'slurp' },
  ],
  'ice-cream': [{ at: 0.46, id: 'shimmer' }],
  popcorn: [{ at: 0.2, id: 'pop' }],
  'birthday-cake': [{ at: 0.52, id: 'puff' }],
  boba: [{ at: 0.52, id: 'slurp' }],
  watermelon: [
    { at: 0.34, id: 'crunch' },
    { at: 0.46, id: 'crunch' },
    { at: 0.62, id: 'puff' },
  ],
  pizza: [{ at: 0.4, id: 'crunch' }],
  gaming: [
    { at: 0.2, id: 'arcade' },
    { at: 0.62, id: 'level-up' },
  ],
  basketball: [{ at: 0.58, id: 'whoosh' }],
  'yo-yo': [
    { at: 0.2, id: 'whoosh' },
    { at: 0.55, id: 'whoosh' },
    { at: 0.65, id: 'whoosh' },
  ],
  'paper-plane': [{ at: 0.54, id: 'whoosh' }],
  cupid: [{ at: 0.5, id: 'twang' }],
  'magic-cube': [
    { at: 0.17, id: 'click' },
    { at: 0.61, id: 'level-up' },
  ],
  'pom-poms': [
    { at: 0.26, id: 'rattle' },
    { at: 0.5, id: 'rattle' },
  ],
  photo: [{ at: 0.35, id: 'snap' }],
  'light-sword': [{ at: 0.14, id: 'saber' }],
  maracas: [
    { at: 0.18, id: 'rattle' },
    { at: 0.4, id: 'rattle' },
    { at: 0.62, id: 'rattle' },
  ],
  'folding-fan': [{ at: 0.2, id: 'click' }],
  'sky-lantern': [{ at: 0.44, id: 'shimmer' }],
  'grow-flower': [
    { at: 0.3, id: 'pour' },
    { at: 0.52, id: 'shimmer' },
  ],
  'santa-gift': [
    { at: 0.12, id: 'sleigh' },
    { at: 0.54, id: 'whoosh' },
  ],
  'christmas-tree': [{ at: 0.42, id: 'shimmer' }],
  fireworks: [
    { at: 0.14, id: 'fizz' },
    { at: 0.34, id: 'whoosh' },
  ],
  countdown: [
    { at: 0.21, id: 'beep' },
    { at: 0.32, id: 'beep' },
    { at: 0.435, id: 'beep' },
  ],
  'easter-egg': [{ at: 0.33, id: 'rattle' }],
  'egg-hunt': [
    { at: 0.44, id: 'level-up' },
    { at: 0.7, id: 'click' },
  ],
  'love-letter': [{ at: 0.5, id: 'shimmer' }],
  'chocolate-box': [
    { at: 0.17, id: 'pop' },
    { at: 0.54, id: 'crunch' },
  ],
  carnival: [
    { at: 0.1, id: 'pandeiro' },
    { at: 0.36, id: 'pandeiro' },
  ],
  tambourine: [
    { at: 0.17, id: 'pandeiro' },
    { at: 0.46, id: 'pandeiro' },
  ],
  'fishing-game': [
    { at: 0.5, id: 'bubbles' },
    { at: 0.62, id: 'level-up' },
  ],
  bonfire: [
    { at: 0.05, id: 'campfire' },
    { at: 0.45, id: 'campfire' },
  ],
  pumpkin: [{ at: 0.24, id: 'spooky' }],
  ghost: [{ at: 0.12, id: 'spooky' }],
  d20: [{ at: 0.12, id: 'rattle' }],
  potion: [
    { at: 0.27, id: 'pop' },
    { at: 0.46, id: 'gulp' },
    { at: 0.68, id: 'level-up' },
  ],
  coxinha: [
    { at: 0.36, id: 'crunch' },
    { at: 0.68, id: 'crunch' },
  ],
  pastel: [
    { at: 0.31, id: 'crunch' },
    { at: 0.77, id: 'crunch' },
  ],
  'sugarcane-juice': [
    { at: 0.31, id: 'slurp' },
    { at: 0.6, id: 'slurp' },
  ],
  pamonha: [
    { at: 0.26, id: 'rustle' },
    { at: 0.52, id: 'gulp' },
    { at: 0.74, id: 'gulp' },
  ],
  brigadeiro: [
    { at: 0.18, id: 'stir' },
    { at: 0.61, id: 'stir' },
  ],
  'cheese-bread': [
    { at: 0.56, id: 'snap' },
    { at: 0.71, id: 'crunch' },
  ],
  chimarrao: [{ at: 0.34, id: 'slurp' }],
  cafezinho: [
    { at: 0.22, id: 'pour' },
    { at: 0.6, id: 'slurp' },
  ],
  'junina-dress': [
    { at: 0.12, id: 'whoosh' },
    { at: 0.44, id: 'forro' },
  ],
  quadrilha: [
    { at: 0.02, id: 'forro' },
    { at: 0.353, id: 'forro' },
    { at: 0.66, id: 'forro' },
  ],
  'bonfire-dance': [
    { at: 0.02, id: 'forro' },
    { at: 0.05, id: 'campfire' },
    { at: 0.353, id: 'forro' },
    { at: 0.5, id: 'campfire' },
    { at: 0.66, id: 'forro' },
  ],
  pray: [{ at: 0.12, id: 'church-bell' }],
  'dentist-fear': [{ at: 0.1, id: 'drill' }],
  football: [
    { at: 0.22, id: 'kick' },
    { at: 0.35, id: 'kick' },
    { at: 0.48, id: 'kick' },
    { at: 0.6, id: 'kick' },
    { at: 0.73, id: 'kick' },
  ],
  kite: [
    { at: 0.05, id: 'wind' },
    { at: 0.42, id: 'whoosh' },
    { at: 0.56, id: 'whoosh' },
    { at: 0.7, id: 'whoosh' },
  ],
  berimbau: [{ at: 0.22, id: 'berimbau' }],
  ...DAILY_EMOTE_SOUNDS,
  ...HOME_EMOTE_SOUNDS,
  ...GAME_SOUNDS,
}

const listeners = new Set<(id: EmoteSoundId) => void>()

export function publishEmoteSound(id: EmoteSoundId): void {
  for (const listener of listeners) listener(id)
}

export function subscribeEmoteSound(listener: (id: EmoteSoundId) => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Until the config arrives; mirrors `soundVolume` in `config/schemas/character.rs`. */
export const DEFAULT_SOUND_VOLUME = 0.5

/** `character.soundEnabled` + `character.soundVolume` (0..100) as the 0..1 gain of the effects. */
export function soundVolumeFromConfig(enabled: unknown, volume: unknown): number {
  if (enabled === false) return 0
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return DEFAULT_SOUND_VOLUME
  return clamp01(volume / 100)
}
