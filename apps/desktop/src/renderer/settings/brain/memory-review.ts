import type { LearnedFact } from './memory-types'

export const REVIEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Facts learned in the last week that the user has not reviewed yet, newest first.
 * `reviewedAt` is `memory.reviewedAt`; a value ahead of the clock is ignored.
 */
export function factsToReview(facts: LearnedFact[], reviewedAt: number, now: number): LearnedFact[] {
  const since = Math.max(now - REVIEW_WINDOW_MS, reviewedAt <= now ? reviewedAt : 0)
  return facts.filter((fact) => fact.updatedAt > since).sort((a, b) => b.updatedAt - a.updatedAt)
}
