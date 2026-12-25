import { describe, expect, it } from 'vitest'
import { createDeck, strengthSteps } from '../truco-deck'
import { startTrucoRound } from '../truco-engine'
import { EMPTY_TAUNTS } from '../truco-types'

describe('truco variants', () => {
  it('mineiro has fixed manilhas ranked zap > 7 copas > espadilha > 7 ouros above every other card', () => {
    const deck = createDeck('mineiro')
    const power = (rank: string, suit: string) => deck.find((c) => c.rank === rank && c.suit === suit)?.power ?? 0
    const order = [power('4', 'paus'), power('7', 'copas'), power('A', 'espadas'), power('7', 'ouros')]
    expect(order).toEqual([...order].sort((a, b) => b - a))
    const nonManilhaMax = Math.max(...deck.filter((c) => !c.isManilha).map((c) => c.power))
    expect(Math.min(...order)).toBeGreaterThan(nonManilhaMax)
    expect(deck.filter((c) => c.isManilha)).toHaveLength(4)
  })

  it('paulista derives the manilha from the vira, as before', () => {
    const state = startTrucoRound(undefined, EMPTY_TAUNTS, false, 'paulista')
    expect(state.variant).toBe('paulista')
    expect(state.vira).toBeDefined()
    expect(state.stake).toBe(1)
  })

  it('mineiro deals no vira and a hand is worth 2 points', () => {
    const state = startTrucoRound(undefined, EMPTY_TAUNTS, false, 'mineiro')
    expect(state.variant).toBe('mineiro')
    expect(state.vira).toBeUndefined()
    expect(state.stake).toBe(2)
    expect(new Set([...state.userHand, ...state.mikaHand].map((c) => c.id)).size).toBe(6)
  })
})

describe('strengthSteps', () => {
  const read = (steps: ReturnType<typeof strengthSteps>) => steps.map((s) => `${s.rank}${s.suit ? `-${s.suit}` : ''}`)

  it('paulista puts the four manilhas of the vira on top and drops that rank from the ordinary cards', () => {
    expect(read(strengthSteps('A')).slice(0, 6)).toEqual(['A-paus', 'A-copas', 'A-espadas', 'A-ouros', '3', '2'])
    expect(read(strengthSteps('A'))).not.toContain('A')
  })

  it('mineiro keeps the 7, A and 4 that are not manilhas in their ordinary place', () => {
    const order = read(strengthSteps('mineiro'))
    expect(order.slice(0, 5)).toEqual(['4-paus', '7-copas', 'A-espadas', '7-ouros', '3'])
    expect(order).toEqual(expect.arrayContaining(['A', '7', '4']))
    expect(order.at(-1)).toBe('4')
  })
})
