import { describe, expect, it } from 'vitest'
import { mikaPlayedCard, trucoBeat, trucoResult } from '../truco-beats'
import { computeCardPower, type Rank, type Suit, type TrucoCard } from '../truco-deck'
import {
  callTruco,
  mikaRespondToCall,
  playMikaTurn,
  playUserCard,
  respondToCall,
  startNextHand,
  startTrucoRound,
  type TrucoGameState,
} from '../truco-engine'

function card(rank: Rank, suit: Suit): TrucoCard {
  return { id: `${rank}-${suit}`, rank, suit, name: `${rank} de ${suit}`, ...computeCardPower(rank, suit, 'Q') }
}

function table(overrides: Partial<TrucoGameState> = {}): TrucoGameState {
  return {
    ...startTrucoRound(),
    manilhaRank: 'Q',
    userHand: [card('3', 'paus'), card('2', 'copas'), card('4', 'ouros')],
    mikaHand: [card('A', 'espadas'), card('K', 'paus'), card('7', 'copas')],
    ...overrides,
  }
}

const STRONG = [card('Q', 'paus'), card('Q', 'copas'), card('3', 'ouros')]

describe('mikaPlayedCard', () => {
  it('is her card on the table, not the user playing nor a new deal', () => {
    const hers = table({ turn: 'mika' })
    expect(mikaPlayedCard(hers, playMikaTurn(hers, 1))).toBe(true)
    const mine = table()
    expect(mikaPlayedCard(mine, playUserCard(mine, card('3', 'paus').id))).toBe(false)
    const dealt = table({ handNumber: mine.handNumber + 1, mikaHand: [card('A', 'espadas')] })
    expect(mikaPlayedCard(mine, dealt)).toBe(false)
  })
})

describe('trucoBeat', () => {
  it('Mika calling truco, and raising the user to seis, are the shouts of that call', () => {
    const before = table({ turn: 'mika', mikaHand: STRONG })
    const called = playMikaTurn(before)
    expect(called.pendingCall).toEqual({ by: 'mika', level: 1 })
    expect(trucoBeat(before, called)).toBe('callTruco')

    const asked = callTruco(table({ mikaHand: STRONG }), 'user')
    expect(trucoBeat(asked, mikaRespondToCall(asked))).toBe('callSeis')
  })

  it("the user's own call is not Mika's line", () => {
    const before = table()
    expect(trucoBeat(before, callTruco(before, 'user'))).toBeUndefined()
  })

  it('tells apart accepting, running and making the user run', () => {
    const asked = callTruco(table(), 'user')
    expect(trucoBeat(asked, respondToCall(asked, 'mika', 'accept'))).toBe('mikaAccepts')
    expect(trucoBeat(asked, respondToCall(asked, 'mika', 'fold'))).toBe('mikaFolds')

    const called = callTruco(table({ turn: 'mika' }), 'mika')
    const ran = respondToCall(called, 'user', 'fold')
    expect(trucoBeat(called, ran)).toBe('userFolds')
    expect(trucoResult(ran)).toMatchObject({ result: 'lose', ending: 'userFolds', score: ran.score })
  })

  it('reacts to a closed trick, then to the hand, and stays quiet on an open one', () => {
    const start = table()
    const open = playUserCard(start, card('3', 'paus').id)
    expect(trucoBeat(start, open)).toBeUndefined()
    const closed = playMikaTurn(open)
    expect(trucoBeat(open, closed)).toBe('userWinsTrick')
    const second = playUserCard(closed, card('2', 'copas').id)
    expect(trucoBeat(second, playMikaTurn(second))).toBe('userWinsHand')
  })

  it('a hand decided on the deal still counts right after another finished hand', () => {
    const over = table({ handWinner: 'user', phase: 'handOver' })
    const dealtOver = { ...startNextHand(over), handWinner: 'mika' as const, lastCall: undefined }
    expect(trucoBeat(over, dealtOver)).toBe('mikaWinsHand')
  })
})
