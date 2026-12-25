import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MiniGameLevel } from '../mini-game-level'
import type { Rank, Suit, TrucoCard } from '../truco-deck'
import { computeCardPower, startTrucoRound, type TrucoGameState } from '../truco-engine'
import { answerCallAt, playMikaTurnAt } from '../truco-levels'
import { bestMikaCard, mikaOdds } from '../truco-odds'

function card(rank: Rank, suit: Suit): TrucoCard {
  return { id: `${rank}-${suit}`, rank, suit, name: `${rank} de ${suit}`, ...computeCardPower(rank, suit, 'Q') }
}

function table(overrides: Partial<TrucoGameState>): TrucoGameState {
  const weak = [card('4', 'ouros'), card('5', 'copas'), card('6', 'paus')]
  return { ...startTrucoRound(), manilhaRank: 'Q', mikaHand: weak, leader: 'mika', turn: 'mika', ...overrides }
}

const swap = { user: 'mika', mika: 'user', draw: 'draw' } as const

/** The same table seen from the other chair, so Mika's own code can play the user. */
function mirror(state: TrucoGameState): TrucoGameState {
  const { userHand, mikaHand, score, pendingCall, lastCall, handWinner, matchWinner, maoDeOnzePlayer } = state
  return {
    ...state,
    userHand: mikaHand,
    mikaHand: userHand,
    score: { user: score.mika, mika: score.user },
    turn: swap[state.turn],
    leader: swap[state.leader],
    dealer: swap[state.dealer],
    pendingCall: pendingCall && { ...pendingCall, by: swap[pendingCall.by] },
    lastCall: lastCall && { ...lastCall, by: swap[lastCall.by], responder: swap[lastCall.responder] },
    handWinner: handWinner && swap[handWinner],
    matchWinner: matchWinner && swap[matchWinner],
    maoDeOnzePlayer: maoDeOnzePlayer && swap[maoDeOnzePlayer],
    bazas: state.bazas.map((baza) => ({
      userCard: baza.mikaCard,
      mikaCard: baza.userCard,
      userHidden: baza.mikaHidden,
      mikaHidden: baza.userHidden,
      winner: baza.winner && swap[baza.winner],
    })),
  }
}

/** Points per hand Mika makes at `level` against a user who plays like her normal self. */
function edge(level: MiniGameLevel, hands: number): number {
  let total = 0
  for (let i = 0; i < hands; i++) {
    let state = startTrucoRound({ user: 0, mika: 0 }, 'paulista', { dealer: i % 2 ? 'user' : 'mika' })
    while (!state.handWinner) {
      const mikaActs = state.pendingCall ? state.pendingCall.by === 'user' : state.turn === 'mika'
      const act = state.pendingCall ? answerCallAt : playMikaTurnAt
      state = mikaActs ? act(state, level, Math.random()) : mirror(act(mirror(state), 'normal', Math.random()))
    }
    total += state.score.mika - state.score.user
  }
  return total / hands
}

function seedRandom(seed: number): void {
  let state = seed
  vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 2 ** 32
  })
}

describe('truco levels', () => {
  afterEach(() => vi.restoreAllMocks())

  // 1750 simulated hands: about 2 s alone, past the default 5 s on a loaded runner.
  it('gives points away on easy and takes them on hard against the same player', { timeout: 40_000 }, () => {
    seedRandom(7)
    expect(edge('easy', 1500)).toBeLessThan(-0.1)
    expect(edge('hard', 250)).toBeGreaterThan(0.2)
  })

  it('reads the odds without looking at the cards the user holds', () => {
    const state = table({ mikaHand: [card('3', 'paus'), card('2', 'copas'), card('Q', 'ouros')] })
    const oddsAgainst = (userHand: TrucoCard[]) => {
      seedRandom(11)
      return mikaOdds({ ...state, userHand })
    }
    const strong = oddsAgainst([card('Q', 'paus'), card('Q', 'copas'), card('Q', 'espadas')])
    expect(strong).toBe(oddsAgainst([card('4', 'paus'), card('4', 'copas'), card('4', 'espadas')]))
  })

  it('on hard accepts any raise holding the top card in the last trick, and runs from a lost one', () => {
    const won = { userCard: card('4', 'paus'), mikaCard: card('5', 'paus'), winner: 'mika' } as const
    const lost = { userCard: card('5', 'espadas'), mikaCard: card('4', 'espadas'), winner: 'user' } as const
    const last = table({
      phase: 'responding',
      pendingCall: { by: 'user', level: 4 },
      bazas: [won, lost],
      userHand: [card('3', 'copas')],
      mikaHand: [card('Q', 'paus')],
    })
    expect(answerCallAt(last, 'hard', 0.5).lastCall?.outcome).toBe('accepted')
    const hopeless = { ...last, mikaHand: [card('4', 'copas')] }
    expect(answerCallAt(hopeless, 'hard', 0.5).lastCall?.outcome).toBe('folded')
  })

  it('on hard keeps the strong card when a weaker one already takes the trick', () => {
    const answering = table({
      bazas: [{ userCard: card('A', 'copas') }],
      userHand: [card('5', 'espadas'), card('6', 'espadas')],
      mikaHand: [card('Q', 'paus'), card('2', 'copas'), card('3', 'paus')],
    })
    seedRandom(3)
    expect(bestMikaCard(answering).card.id).toBe('2-copas')
  })
})
