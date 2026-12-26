import type { Celebration } from './festive-calendar'

/** The celebration on stage now. Her hat, the board in her hands and the clock on screen all read this one. */
let current: Celebration | null = null
const listeners = new Set<() => void>()

export const currentCelebration = (): Celebration | null => current

export function setCelebration(celebration: Celebration | null): void {
  current = celebration
  for (const listener of listeners) listener()
}

export function subscribeCelebration(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Whole seconds left on the clock, 0 from midnight on. */
export const secondsLeft = (zero: number, now = Date.now()): number => Math.max(0, Math.ceil((zero - now) / 1000))
