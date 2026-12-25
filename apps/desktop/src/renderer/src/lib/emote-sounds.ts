import type { VrmBodyAction } from '@mika/sdk/contracts'
import { clamp01 } from '@mika/sdk/utils/clamp'
import type { ScreenHitId } from './screen-burst'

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
export type SoundId = EmoteSoundId | ScreenHitId

interface SoundCue {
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
