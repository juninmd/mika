/**
 * Time curves of a living body, as pure functions of time: no state, no allocation. A sum of sines
 * never stops and never changes its mind, which reads as a pendulum; people drift, then settle into a
 * new posture and stay there for a while.
 */
import { easePose } from './vrm-keyframes'

/** Repeatable pseudo-random value in [-1, 1] for step `n` of the stream `seed`. */
function roll(n: number, seed: number): number {
  const x = Math.sin(n * 127.1 + seed * 311.7) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}

/** Smooth noise in [-1, 1], about one change of direction per `1 / rate` seconds. */
export function drift(t: number, rate: number, seed: number): number {
  const x = t * rate + seed * 17.3
  const n = Math.floor(x)
  return roll(n, seed) + (roll(n + 1, seed) - roll(n, seed)) * easePose(x - n)
}

/** Share of a posture's time spent travelling to it; the rest is held. */
const MOVE_SHARE = 0.42

/** A new posture in [-1, 1] about every `period` seconds, eased into and then held. */
export function settle(t: number, period: number, seed: number): number {
  // Warped clock: postures last between ~0.7 and ~1.4 periods instead of ticking like a metronome.
  const x = t / period + seed * 5.7 + 0.3 * Math.sin((t / period) * 1.1 + seed)
  const n = Math.floor(x)
  const from = roll(n - 1, seed)
  return from + (roll(n, seed) - from) * easePose((x - n) / MOVE_SHARE)
}

/** Weight on one leg, then the other (1 = her left): people alternate legs more than they repeat one. */
export function standingLeg(t: number, period: number, seed: number): number {
  const x = t / period + 0.3 * Math.sin((t / period) * 1.1 + seed)
  const n = Math.floor(x)
  const side = (k: number) => (k % 2 === 0 ? 1 : -1) * (0.7 + 0.3 * roll(k, seed))
  return side(n - 1) + (side(n) - side(n - 1)) * easePose((x - n) / MOVE_SHARE)
}

const BREATH_SEC = 4.2
const INHALE_SHARE = 0.38
const EXHALE_END = 0.86

/**
 * Chest volume, 0 (empty) to 1; a deeper breath goes a little past it. In is quicker than out, and the
 * lungs rest empty before the next one. One curve for the whole body: chest and shoulders breathing on
 * two clocks looked like two people.
 */
export function breathAt(t: number): number {
  const x = t / BREATH_SEC + 0.12 * Math.sin(t * 0.17)
  const n = Math.floor(x)
  const p = x - n
  const depth = 0.88 + 0.22 * roll(n, 9)
  return depth * easePose(p / INHALE_SHARE) * (1 - easePose((p - INHALE_SHARE) / (EXHALE_END - INHALE_SHARE)))
}
