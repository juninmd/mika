import type { VrmBodyAction } from '@mika/sdk/contracts'
import { clamp01 } from '@mika/sdk/utils/clamp'
import type { ScreenBurstId } from './screen-burst'

/** Sounds of the emotes themselves. What lands on the screen brings its own, named after the burst. */
export type EmoteSoundId = 'whoosh' | 'clink' | 'level-up' | 'rain' | 'fizz' | 'bubbles' | 'flip' | 'shimmer'
export type SoundId = EmoteSoundId | ScreenBurstId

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
