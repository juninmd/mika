/**
 * Beat sway: the STT music gate (`voice/music_gate.rs`) reports that the mic is hearing music, and
 * the mic tap's 20 ms chunks become beat pulses the avatar body follows. Energy detector adapted from
 * Puppet's `stream/beat_sync.zig` (MIT, Copyright (c) 2026 Somme4096).
 */

/** How long one music verdict lasts: the gate only judges closed utterances, and nonstop music keeps
 * one open up to `MAX_UTTERANCE_MS` (45 s). A song that stops simply stops producing beats. */
export const MUSIC_HOLD_MS = 60_000
/** ~1 s of 20 ms chunks: the average that separates a beat from the background energy. */
const HISTORY_LEN = 50
const ENERGY_RATIO = 1.35
/** Mean square below this is quiet room, not a beat, however it compares to the average. */
const MIN_ENERGY = 0.002
const MIN_BEAT_INTERVAL_MS = 220
const PULSE_DECAY_MS = 180

/** Below this the pulse is invisible: rest instead of an endless decaying tail. */
const MIN_PULSE = 0.01

export type BeatSample = { pulse: number; side: number }

export const NO_BEAT: BeatSample = Object.freeze({ pulse: 0, side: 1 })

export class BeatDetector {
  private readonly history: number[] = []
  private lastBeatAt = Number.NEGATIVE_INFINITY
  private strength = 0
  private side = 1

  /** One chunk's mean square energy; true when it is a beat. */
  push(energy: number, now: number): boolean {
    if (!Number.isFinite(energy)) return false
    const avg = this.history.length ? this.history.reduce((sum, v) => sum + v, 0) / this.history.length : 0
    this.history.push(energy)
    if (this.history.length > HISTORY_LEN) this.history.shift()
    const ratio = avg > 0 ? energy / avg : 0
    const beat = now - this.lastBeatAt >= MIN_BEAT_INTERVAL_MS && energy >= MIN_ENERGY && ratio >= ENERGY_RATIO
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
    const pulse = since >= 0 ? this.strength * Math.exp(-since / PULSE_DECAY_MS) : 0
    return pulse < MIN_PULSE ? NO_BEAT : { pulse, side: this.side }
  }

  reset(): void {
    this.history.length = 0
    this.lastBeatAt = Number.NEGATIVE_INFINITY
    this.strength = 0
  }
}

const detector = new BeatDetector()
let musicUntil = 0

/** The STT said the utterance was music: listen for beats for the next `MUSIC_HOLD_MS`. */
export function markMusicHeard(now = performance.now()): void {
  if (now >= musicUntil) detector.reset()
  musicUntil = now + MUSIC_HOLD_MS
}

/** One 16 kHz mic chunk from the speech tap; ignored (no math) without recent music. */
export function feedMusicAudio(chunk: Float32Array, now = performance.now()): void {
  if (now >= musicUntil || chunk.length === 0) return
  let sum = 0
  for (const sample of chunk) sum += sample * sample
  detector.push(sum / chunk.length, now)
}

/** Current beat pulse; `NO_BEAT` with the sway off (`character.musicSway`) or without recent music. */
export function sampleMusicBeat(now = performance.now(), enabled = true): BeatSample {
  if (!enabled || now >= musicUntil) return NO_BEAT
  return detector.sample(now)
}
