import type { FestiveDate } from './festive-calendar'
import { publishScreenBurst, randomLanding, type ScreenBurstId } from './screen-burst'

/** What drifts over the window by itself on each date. */
export const FESTIVE_BURSTS: Record<FestiveDate, readonly ScreenBurstId[]> = {
  christmas: ['snowfall'],
  'new-year': ['fireworks', 'confetti'],
  carnival: ['streamers', 'confetti'],
  easter: ['eggs', 'petals'],
  'geek-pride': ['level-up', 'sparkle'],
  valentines: ['hearts', 'petals'],
  'festa-junina': ['embers'],
  halloween: ['bats'],
}

/** Late enough for her to be on stage, early enough to be noticed the day it starts. */
const FIRST_MS = 25_000
const EVERY_MS = [5 * 60_000, 10 * 60_000] as const

/** Decoration, never a cue: silent, brief and minutes apart. Returns the way to stop it. */
export function startFestiveAmbience(date: FestiveDate): () => void {
  const pool = FESTIVE_BURSTS[date]
  let turn = 0
  let timer = setTimeout(show, FIRST_MS)
  function show(): void {
    publishScreenBurst({ id: pool[turn++ % pool.length], silent: true, ...randomLanding() })
    timer = setTimeout(show, EVERY_MS[0] + Math.random() * (EVERY_MS[1] - EVERY_MS[0]))
  }
  return () => clearTimeout(timer)
}
