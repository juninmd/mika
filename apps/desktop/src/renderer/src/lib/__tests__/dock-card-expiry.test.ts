import { describe, expect, it } from 'vitest'
import { CARD_MS, pruneExpiredCards } from '../dock-card-expiry'

const card = (id: string, arrivedAt: number) => ({ id, arrivedAt })

describe('pruneExpiredCards', () => {
  it('keeps a card that arrived less than CARD_MS ago', () => {
    const cards = [card('a', 0)]
    expect(pruneExpiredCards(cards, CARD_MS - 1)).toEqual(cards)
  })

  it('expires a card once CARD_MS has passed since its own arrival', () => {
    expect(pruneExpiredCards([card('a', 0)], CARD_MS)).toEqual([])
  })

  it('expires the old card even while newer cards keep arriving', () => {
    // Regression: a timer keyed on the cards array was reset by every push, so an old card never expired.
    const cards = [card('old', 0), card('new', CARD_MS - 5_000)]
    expect(pruneExpiredCards(cards, CARD_MS + 1_000)).toEqual([card('new', CARD_MS - 5_000)])
  })

  it('keeps the arrival order of the survivors', () => {
    const cards = [card('a', 0), card('b', 1_000), card('c', 25_000)]
    expect(pruneExpiredCards(cards, 20_500).map((c) => c.id)).toEqual(['b', 'c'])
  })

  it('returns the same array when nothing expired, so React skips a re-render', () => {
    const cards = [card('a', 10_000)]
    expect(pruneExpiredCards(cards, 15_000)).toBe(cards)
  })

  it('handles an empty list', () => {
    expect(pruneExpiredCards([], 1_000_000)).toEqual([])
  })
})
