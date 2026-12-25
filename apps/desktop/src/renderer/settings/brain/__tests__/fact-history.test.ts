import { describe, expect, it } from 'vitest'
import { replacedFacts } from '../fact-history'
import type { LearnedFact } from '../memory-types'

function fact(id: string, extra: Partial<LearnedFact> = {}): LearnedFact {
  return { id, subject: 'usuário', fact: id, confidence: 0.8, updatedAt: 1, ...extra }
}

describe('replacedFacts', () => {
  it('links a current fact to every one it replaced', () => {
    const facts = [
      fact('tea'),
      fact('coffee', { active: false, supersededBy: 'tea' }),
      fact('espresso', { active: false, supersededBy: 'tea' }),
      fact('games'),
    ]
    const replaced = replacedFacts(facts)
    expect(replaced.get('tea')?.map((f) => f.id)).toEqual(['coffee', 'espresso'])
    expect(replaced.has('games')).toBe(false)
  })

  it('ignores a leftover link on a fact that is active again', () => {
    expect(replacedFacts([fact('tea'), fact('coffee', { active: true, supersededBy: 'tea' })]).size).toBe(0)
  })
})
