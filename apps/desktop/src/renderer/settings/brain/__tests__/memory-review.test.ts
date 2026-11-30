import { describe, expect, it } from 'vitest'
import { factsToReview, REVIEW_WINDOW_MS } from '../memory-review'
import type { LearnedFact } from '../memory-types'

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

function fact(id: string, updatedAt: number): LearnedFact {
  return { id, subject: 'usuário', fact: id, confidence: 0.8, updatedAt }
}

describe('factsToReview', () => {
  it('lists only what was learned in the last week, newest first', () => {
    const facts = [fact('old', NOW - REVIEW_WINDOW_MS - 1), fact('monday', NOW - 3 * DAY), fact('today', NOW - 1000)]
    expect(factsToReview(facts, 0, NOW).map((f) => f.id)).toEqual(['today', 'monday'])
  })

  // "Está tudo certo" grava `memory.reviewedAt`: o que já foi revisado não volta a pedir revisão,
  // mas um fato aprendido DEPOIS da revisão volta a aparecer.
  it('drops facts already reviewed and keeps the ones learned after the review', () => {
    const facts = [fact('before', NOW - 3 * DAY), fact('after', NOW - DAY)]
    expect(factsToReview(facts, NOW - 2 * DAY, NOW).map((f) => f.id)).toEqual(['after'])
  })

  it('ignores a review date from the future instead of hiding every new fact', () => {
    expect(factsToReview([fact('today', NOW - 1000)], NOW + DAY, NOW).map((f) => f.id)).toEqual(['today'])
  })
})
