import { subscribeMicLevel } from './mic-level-bus'

/**
 * Beat sway: the STT music gate (`voice/music_gate.rs`) reports that the mic is hearing music, and
 * the mic level (10x/s) becomes beat pulses the avatar body follows. Energy detector adapted from
 * Puppet's `stream/beat_sync.zig` (MIT, Copyright (c) 2026 Somme4096).
 */

/** How long one music verdict lasts: the gate only judges closed utterances, and nonstop music keeps
 * one open up to `MAX_UTTERANCE_MS` (45 s). A song that stops simply stops producing beats. */
export const MUSIC_HOLD_MS = 60_000
/** ~4 s of history at 10 samples/s: the average that separates a beat from the background level. */
const HISTORY_LEN = 40
const ENERGY_RATIO = 1.35
const MIN_LEVEL = 0.04
const MIN_BEAT_INTERVAL_MS = 280
const PULSE_DECAY_MS = 180

export type BeatSample = { pulse: number; side: number }

export const NO_BEAT: BeatSample = Object.freeze({ pulse: 0, side: 1 })

export class BeatDetector {
  private readonly history: number[] = []
  private lastBeatAt = Number.NEGATIVE_INFINITY
  private strength = 0
  private side = 1

  /** One 0..1 level sample; true when it is a beat. */
  push(level: number, now: number): boolean {
    const energy = Number.isFinite(level) ? level * level : 0
    const avg = this.history.length ? this.history.reduce((sum, v) => sum + v, 0) / this.history.length : 0
    this.history.push(energy)
    if (this.history.length > HISTORY_LEN) this.history.shift()
    const ratio = avg > 0 ? energy / avg : 0
    const beat = now - this.lastBeatAt >= MIN_BEAT_INTERVAL_MS && level >= MIN_LEVEL && ratio >= ENERGY_RATIO
    if (!beat) return false
    this.lastBeatAt = now
    this.strength = Math.min(1, Math.max(0.35, (ratio - 1) / 2))
    // Alternate sides per beat so the body rocks back and forth instead of hitting one shoulder.
    this.side = -this.side
    return true
  }

  /** 0..1 pulse decaying since the last beat; computed per frame so it animates smoothly. */
  sample(now: number): BeatSample {
    const since = now - this.lastBeatAt
    if (!(since >= 0)) return NO_BEAT
    return { pulse: this.strength * Math.exp(-since / PULSE_DECAY_MS), side: this.side }
  }

  reset(): void {
    this.history.length = 0
    this.lastBeatAt = Number.NEGATIVE_INFINITY
    this.strength = 0
  }
}

const detector = new BeatDetector()
let musicUntil = 0
let unsubscribe: (() => void) | null = null

function onMicLevel({ level }: { level: number }): void {
  const now = performance.now()
  if (now > musicUntil) {
    stopListening()
    return
  }
  detector.push(level, now)
}

function stopListening(): void {
  unsubscribe?.()
  unsubscribe = null
  detector.reset()
}

/** The STT said the utterance was music: listen for beats for the next `MUSIC_HOLD_MS`. */
export function markMusicHeard(now = performance.now()): void {
  musicUntil = now + MUSIC_HOLD_MS
  unsubscribe ??= subscribeMicLevel(onMicLevel)
}

/** Current beat pulse; `NO_BEAT` with the sway off (`character.musicSway`) or without recent music. */
export function sampleMusicBeat(now = performance.now(), enabled = true): BeatSample {
  if (!enabled || now > musicUntil) return NO_BEAT
  return detector.sample(now)
}
