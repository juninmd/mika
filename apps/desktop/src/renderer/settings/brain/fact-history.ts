import type { LearnedFact } from './memory-types'

/**
 * What each current fact replaced ("drinks coffee" → "switched to tea"), by the id of the current
 * one. Deleting a fact brings these back, so the panel shows them before the user decides.
 */
export function replacedFacts(facts: LearnedFact[]): Map<string, LearnedFact[]> {
  const replaced = new Map<string, LearnedFact[]>()
  for (const fact of facts) {
    if (fact.active !== false || !fact.supersededBy) continue
    replaced.set(fact.supersededBy, [...(replaced.get(fact.supersededBy) ?? []), fact])
  }
  return replaced
}
