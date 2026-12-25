import { describe, expect, it } from 'vitest'
import { LineDeck, readMiniGameLines } from '../mini-game-lines'

describe('readMiniGameLines', () => {
  it('keeps only beats with something to say', () => {
    const data = { lines: { mikaScores: ['Essa entrou!', ''], userScores: [42], tie: [] } }
    expect(readMiniGameLines(data)).toEqual({ mikaScores: ['Essa entrou!'] })
  })

  it('is unavailable (null) when the model produced nothing usable', () => {
    expect(readMiniGameLines({ lines: null })).toBeNull()
    expect(readMiniGameLines(undefined)).toBeNull()
    expect(readMiniGameLines({ lines: { tie: [' '] } })).toBeNull()
  })
})

describe('LineDeck', () => {
  it('says every line of a beat once before repeating and flags the last one', () => {
    const deck = new LineDeck({ tie: ['a', 'b'], mikaWins: ['c'] })
    expect(deck.draw('tie')).toEqual({ line: 'a', isLast: false })
    expect(deck.draw('mikaWins')).toEqual({ line: 'c', isLast: true })
    expect(deck.draw('tie')).toEqual({ line: 'b', isLast: true })
    expect(deck.draw('tie')?.line).toBe('a')
  })

  it('has nothing for a beat the model skipped', () => {
    expect(new LineDeck({}).draw('tie')).toBeNull()
  })
})
