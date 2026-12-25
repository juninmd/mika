/**
 * Hits on the "glass" of her window: an emote that reaches the viewer (a tomato, a punch, a kiss) publishes
 * a burst here and `ScreenBurstOverlay` paints it over the whole window, whatever avatar is on stage.
 */
export const SCREEN_BURSTS = [
  'tomato',
  'cream',
  'snow',
  'water',
  'paint',
  'glass',
  'energy',
  'fire',
  'lightning',
  'cards',
  'confetti',
  'kiss',
  'hearts',
  'sparkle',
  'petals',
  'coins',
] as const

export type ScreenBurstId = (typeof SCREEN_BURSTS)[number]

export interface ScreenBurst {
  id: ScreenBurstId
  /** Where it lands, as a share of the window (0..1 from the top left). */
  x: number
  y: number
}

type Listener = (burst: ScreenBurst) => void
const listeners = new Set<Listener>()

export function publishScreenBurst(burst: ScreenBurst): void {
  for (const listener of listeners) listener(burst)
}

export function subscribeScreenBurst(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** A point near the middle of the window, never twice the same. */
export function randomLanding(rand: () => number = Math.random): { x: number; y: number } {
  return { x: 0.36 + rand() * 0.28, y: 0.3 + rand() * 0.2 }
}
