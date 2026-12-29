/**
 * Beat sway, from two sources. A song on the computer comes with its tempo (`setSongBeat`, Rust
 * `computer_audio/song.rs`) and wins. A song in the room only reaches the mic: the STT music gate
 * (`voice/music_gate.rs`) reports it, and the mic tap's 20 ms chunks become beat pulses. Energy detector adapted from
 * Puppet's `stream/beat_sync.zig` (MIT, Copyright (c) 2026 Somme4096).
 */

import type { AvatarSongBeatEvent } from '@mika/sdk/contracts'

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

/** Two missed repeats of the backend's 2 s tick, and some slack: the song is over. */
export const SONG_FORGOTTEN_MS = 7_000
const SONG_PULSE = 0.7

/** The beats of a song whose tempo is known, between one report and the next. */
export class BeatGrid {
  private anchor = 0
  private period = 0
  private side = 1

  /** A new report nudges the grid without swapping the side she is on. */
  align(bpm: number, sinceBeatMs: number, now: number): void {
    const anchor = now - sinceBeatMs
    if (this.period > 0) this.side = this.sideOf(Math.round((anchor - this.anchor) / this.period))
    this.anchor = anchor
    this.period = 60_000 / bpm
  }

  clear(): void {
    this.period = 0
  }

  sample(now: number): BeatSample {
    if (this.period <= 0) return NO_BEAT
    const beat = Math.floor((now - this.anchor) / this.period)
    const since = now - this.anchor - beat * this.period
    const pulse = SONG_PULSE * Math.exp(-since / PULSE_DECAY_MS)
    return pulse < MIN_PULSE ? NO_BEAT : { pulse, side: this.sideOf(beat) }
  }

  private sideOf(beat: number): number {
    return beat % 2 === 0 ? this.side : -this.side
  }
}

const grid = new BeatGrid()
let songUntil = 0

/** What the backend says about the song on the computer. A song without a clear beat gets no pulses. */
export function setSongBeat({ playing, bpm, sinceBeatMs }: AvatarSongBeatEvent, now = performance.now()): void {
  songUntil = playing ? now + SONG_FORGOTTEN_MS : 0
  if (playing && bpm && sinceBeatMs !== null) grid.align(bpm, sinceBeatMs, now)
  else grid.clear()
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
  if (!enabled) return NO_BEAT
  if (now < songUntil) return grid.sample(now)
  if (now >= musicUntil) return NO_BEAT
  return detector.sample(now)
}
