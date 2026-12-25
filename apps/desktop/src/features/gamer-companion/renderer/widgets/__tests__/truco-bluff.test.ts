import { describe, expect, it } from 'vitest'
import type { Rank, Suit, TrucoCard } from '../truco-deck'
import {
  callTruco,
  computeCardPower,
  mikaRespondToCall,
  playMikaTurn,
  startTrucoRound,
  type TrucoGameState,
} from '../truco-engine'

function card(rank: Rank, suit: Suit): TrucoCard {
  return { id: `${rank}-${suit}`, rank, suit, name: `${rank} de ${suit}`, ...computeCardPower(rank, suit, 'Q') }
}

const WEAK_HAND = [card('4', 'ouros'), card('5', 'copas'), card('6', 'paus')]
const DARING = 0
const TIMID = 0.99

function table(overrides: Partial<TrucoGameState>): TrucoGameState {
  return {
    ...startTrucoRound(),
    manilhaRank: 'Q',
    userHand: [card('3', 'paus'), card('2', 'copas'), card('A', 'espadas')],
    mikaHand: WEAK_HAND,
    leader: 'mika',
    turn: 'mika',
    ...overrides,
  }
}

describe('Mika bluffing at truco', () => {
  it('calls truco on a hopeless hand when she feels daring, and plays on when she does not', () => {
    expect(playMikaTurn(table({}), DARING).pendingCall).toEqual({ by: 'mika', level: 1 })
    expect(playMikaTurn(table({}), TIMID).pendingCall).toBeUndefined()
  })

  it('never bluffs after losing a trick', () => {
    const behind = table({ bazas: [{ userCard: card('3', 'paus'), mikaCard: card('4', 'paus'), winner: 'user' }] })
    expect(playMikaTurn(behind, DARING).pendingCall).toBeUndefined()
  })

  it('runs when her bluff is raised, so calling it out pays the raised stake', () => {
    const bluff = playMikaTurn(table({}), DARING)
    const raised: TrucoGameState = { ...bluff, pendingCall: { by: 'user', level: 2 } }
    const folded = mikaRespondToCall(raised, DARING)
    expect(folded.handWinner).toBe('user')
    expect(folded.score.user).toBe(3)
  })

  it('pays to see a truco with a middling hand, never with an empty one', () => {
    const called = (mikaHand: TrucoCard[]) => callTruco(table({ mikaHand, leader: 'user', turn: 'user' }), 'user')
    const middling = [card('A', 'paus'), card('K', 'paus'), card('4', 'ouros')]
    expect(mikaRespondToCall(called(middling), DARING).lastCall?.outcome).toBe('accepted')
    expect(mikaRespondToCall(called(middling), TIMID).lastCall?.outcome).toBe('folded')
    expect(mikaRespondToCall(called(WEAK_HAND), DARING).lastCall?.outcome).toBe('folded')
  })
})
