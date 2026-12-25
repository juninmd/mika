import { describe, expect, it } from 'vitest'
import type { Rank, Suit, TrucoCard } from '../truco-deck'
import {
  type BazaRecord,
  callTruco,
  canCallTruco,
  canConcealCard,
  computeCardPower,
  createDeck,
  getManilhaRank,
  hasGuaranteedHand,
  mikaRespondToCall,
  playMikaTurn,
  playUserCard,
  resolveTrickWinner,
  resolveUserMaoDeOnze,
  respondToCall,
  restartTrucoMatch,
  startNextHand,
  startTrucoRound,
  type TrucoGameState,
} from '../truco-engine'

function card(rank: Rank, suit: Suit, manilhaRank: Rank = 'Q'): TrucoCard {
  const { power, isManilha } = computeCardPower(rank, suit, manilhaRank)
  return { id: `${rank}-${suit}`, rank, suit, name: `${rank} de ${suit}`, power, isManilha }
}

function baseState(overrides: Partial<TrucoGameState> = {}): TrucoGameState {
  return {
    variant: 'paulista',
    userHand: [card('3', 'paus'), card('2', 'copas'), card('4', 'ouros')],
    mikaHand: [card('A', 'espadas'), card('K', 'paus'), card('7', 'copas')],
    vira: card('J', 'ouros'),
    manilhaRank: 'Q',
    score: { user: 0, mika: 0 },
    stake: 1,
    trucoLevel: 0,
    bazas: [],
    handNumber: 1,
    dealer: 'mika',
    leader: 'user',
    turn: 'user',
    phase: 'playing',
    handMode: 'normal',
    ironHand: false,
    handPointsAwarded: 0,
    ...overrides,
  }
}

function resolvedTrick(winner: BazaRecord['winner']): BazaRecord {
  return { userCard: card('4', 'paus'), mikaCard: card('6', 'copas'), winner }
}

describe('truco deck rules', () => {
  it('wraps the manilha rank from 3 back to 4 and keeps the Paulista suit order', () => {
    expect(getManilhaRank('3')).toBe('4')
    expect(computeCardPower('4', 'paus', '4').power).toBeGreaterThan(computeCardPower('4', 'copas', '4').power)
    expect(computeCardPower('4', 'copas', '4').power).toBeGreaterThan(computeCardPower('4', 'espadas', '4').power)
    expect(computeCardPower('4', 'espadas', '4').power).toBeGreaterThan(computeCardPower('4', 'ouros', '4').power)
    expect(computeCardPower('4', 'ouros', '4').power).toBeGreaterThan(computeCardPower('3', 'paus', '4').power)
  })

  it('deals 3 cards each with a separate vira, Mika as first dealer and the user leading', () => {
    const state = startTrucoRound({ user: 0, mika: 0 })
    expect(state.userHand).toHaveLength(3)
    expect(state.mikaHand).toHaveLength(3)
    expect(state.vira?.id).not.toBe(state.userHand[0]?.id)
    expect(state.dealer).toBe('mika')
    expect(state.leader).toBe('user')
    expect(state.turn).toBe('user')
    expect(state.handNumber).toBe(1)
    expect(state.phase).toBe('playing')
    expect(createDeck('4')).toHaveLength(40)
  })
})

describe('truco trick play', () => {
  it('lets the leader play, waits for the opponent, and gives the next lead to the trick winner', () => {
    const state = baseState()
    const afterUser = playUserCard(state, card('3', 'paus').id)
    expect(afterUser.turn).toBe('mika')
    expect(afterUser.bazas).toHaveLength(1)
    expect(afterUser.bazas[0]?.winner).toBeUndefined()

    const afterMika = playMikaTurn(afterUser)
    expect(afterMika.bazas[0]?.winner).toBe('user')
    expect(afterMika.turn).toBe('user')
    expect(afterMika.leader).toBe('user')

    const afterSecondUser = playUserCard(afterMika, card('2', 'copas').id)
    const handOver = playMikaTurn(afterSecondUser)
    expect(handOver.bazas).toHaveLength(2)
    expect(handOver.handWinner).toBe('user')
    expect(handOver.handPointsAwarded).toBe(1)
    expect(handOver.score.user).toBe(1)
    expect(handOver.phase).toBe('handOver')
  })

  it('stops the hand at two wins and alternates the dealer on the next hand', () => {
    const state = baseState({ score: { user: 3, mika: 2 } })
    const won = playMikaTurn(
      playUserCard(playMikaTurn(playUserCard(state, card('3', 'paus').id)), card('2', 'copas').id),
    )
    expect(won.handWinner).toBe('user')
    expect(won.score.user).toBe(4)

    const next = startNextHand(won)
    expect(next.handNumber).toBe(2)
    expect(next.dealer).toBe('user')
    expect(next.leader).toBe('mika')
    expect(next.turn).toBe('mika')
    expect(next.score).toEqual({ user: 4, mika: 2 })
    expect(next.stake).toBe(1)
  })

  it('Mika leads after winning a trick', () => {
    const state = baseState({
      userHand: [card('4', 'ouros'), card('3', 'paus')],
      mikaHand: [card('2', 'copas'), card('6', 'paus')],
    })
    const afterUser = playUserCard(state, card('4', 'ouros').id)
    const afterMika = playMikaTurn(afterUser)
    expect(afterMika.bazas[0]?.winner).toBe('mika')
    expect(afterMika.turn).toBe('mika')
    expect(afterMika.leader).toBe('mika')

    const mikaLeads = playMikaTurn(afterMika)
    expect(mikaLeads.bazas).toHaveLength(2)
    expect(mikaLeads.bazas[1]?.mikaCard).toBeDefined()
    expect(mikaLeads.turn).toBe('user')
  })
})

describe('truco tie and first-trick rules', () => {
  it('a tie on the first trick gives the hand to the winner of the second', () => {
    const state = baseState({
      bazas: [resolvedTrick('draw')],
      userHand: [card('3', 'paus'), card('2', 'copas')],
      mikaHand: [card('4', 'ouros')],
    })
    const won = playMikaTurn(playUserCard(state, card('3', 'paus').id))
    expect(won.bazas).toHaveLength(2)
    expect(won.handWinner).toBe('user')
  })

  it('a tie on the second trick gives the hand to the first-trick winner', () => {
    const state = baseState({
      bazas: [resolvedTrick('user')],
      userHand: [card('3', 'paus'), card('2', 'copas')],
      mikaHand: [card('3', 'espadas')],
    })
    const tied = playMikaTurn(playUserCard(state, card('3', 'paus').id))
    expect(tied.bazas[1]?.winner).toBe('draw')
    expect(tied.handWinner).toBe('user')
  })

  it('a tie on the third trick after a split gives the hand to the first-trick winner', () => {
    const state = baseState({
      bazas: [resolvedTrick('user'), resolvedTrick('mika')],
      userHand: [card('3', 'paus')],
      mikaHand: [card('3', 'espadas')],
    })
    const tied = playMikaTurn(playUserCard(state, card('3', 'paus').id))
    expect(tied.bazas[2]?.winner).toBe('draw')
    expect(tied.handWinner).toBe('user')
  })

  it('three tied tricks award no point', () => {
    const state = baseState({
      bazas: [resolvedTrick('draw'), resolvedTrick('draw')],
      userHand: [card('3', 'paus')],
      mikaHand: [card('3', 'espadas')],
    })
    const tied = playMikaTurn(playUserCard(state, card('3', 'paus').id))
    expect(tied.bazas).toHaveLength(3)
    expect(tied.handWinner).toBe('draw')
    expect(tied.handPointsAwarded).toBe(0)
    expect(tied.score).toEqual({ user: 0, mika: 0 })
    expect(tied.phase).toBe('handOver')
  })
})

describe('truco concealed card rule', () => {
  it('forbids concealing a card on the first trick', () => {
    const state = baseState()
    expect(canConcealCard(state)).toBe(false)
    expect(playUserCard(state, card('3', 'paus').id, true)).toBe(state)
  })

  it('makes a concealed card lose to any face-up card and lets Mika conceal a low card after the first trick', () => {
    const state = baseState({
      bazas: [resolvedTrick('user')],
      userHand: [card('4', 'ouros'), card('3', 'paus')],
      mikaHand: [card('6', 'paus')],
    })
    expect(canConcealCard(state)).toBe(true)
    const concealed = playUserCard(state, card('4', 'ouros').id, true)
    expect(concealed.bazas[1]?.userHidden).toBe(true)
    const afterMika = playMikaTurn(concealed)
    expect(afterMika.bazas[1]?.winner).toBe('mika')

    const mikaHides = baseState({
      bazas: [resolvedTrick('user')],
      userHand: [card('6', 'paus'), card('3', 'paus')],
      mikaHand: [card('4', 'ouros'), card('6', 'copas')],
    })
    const afterUser = playUserCard(mikaHides, card('6', 'paus').id)
    const hiddenMika = playMikaTurn(afterUser)
    expect(hiddenMika.bazas[1]?.mikaHidden).toBe(true)
    expect(hiddenMika.bazas[1]?.winner).toBe('user')
  })

  it('two concealed cards tie', () => {
    expect(
      resolveTrickWinner({
        userCard: card('3', 'paus'),
        mikaCard: card('4', 'ouros'),
        userHidden: true,
        mikaHidden: true,
        winner: undefined,
      }),
    ).toBe('draw')
  })
})

describe('truco calls and raises', () => {
  it('accepting Truco turns the hand into 3 points and resumes play', () => {
    const called = callTruco(baseState(), 'user')
    expect(called.phase).toBe('responding')
    expect(called.pendingCall).toEqual({ by: 'user', level: 1 })
    const accepted = respondToCall(called, 'mika', 'accept')
    expect(accepted.stake).toBe(3)
    expect(accepted.trucoLevel).toBe(1)
    expect(accepted.phase).toBe('playing')
    expect(accepted.pendingCall).toBeUndefined()
    expect(accepted.turn).toBe('user')
  })

  it('folding Truco gives the caller 1 point and folding Seis/Nove/Doze gives 3/6/9', () => {
    const foldedTruco = respondToCall(callTruco(baseState(), 'user'), 'mika', 'fold')
    expect(foldedTruco.handWinner).toBe('user')
    expect(foldedTruco.handPointsAwarded).toBe(1)
    expect(foldedTruco.score.user).toBe(1)

    const cases = [
      { level: 2, points: 3 },
      { level: 3, points: 6 },
      { level: 4, points: 9 },
    ] as const
    for (const { level, points } of cases) {
      const state = baseState({
        phase: 'responding',
        pendingCall: { by: 'mika', level },
        trucoLevel: (level - 1) as 1 | 2 | 3,
        stake: level === 2 ? 3 : level === 3 ? 6 : 9,
      })
      const folded = respondToCall(state, 'user', 'fold')
      expect(folded.handWinner).toBe('mika')
      expect(folded.handPointsAwarded).toBe(points)
      expect(folded.score.mika).toBe(points)
    }
  })

  it('raises through Truco -> Seis -> Nove -> Doze and refuses a raise above Doze', () => {
    const called = callTruco(baseState(), 'user')
    const raisedSix = respondToCall(called, 'mika', 'raise')
    expect(raisedSix.pendingCall).toEqual({ by: 'mika', level: 2 })
    const raisedNine = respondToCall(raisedSix, 'user', 'raise')
    expect(raisedNine.pendingCall).toEqual({ by: 'user', level: 3 })
    const raisedTwelve = respondToCall(raisedNine, 'mika', 'raise')
    expect(raisedTwelve.pendingCall).toEqual({ by: 'mika', level: 4 })
    expect(respondToCall(raisedTwelve, 'user', 'raise')).toBe(raisedTwelve)
    const accepted = respondToCall(raisedTwelve, 'user', 'accept')
    expect(accepted.stake).toBe(12)
    expect(accepted.trucoLevel).toBe(4)
    expect(canCallTruco(accepted, 'user')).toBe(false)
  })

  it('only lets the challenged player raise after accepting a call', () => {
    const accepted = respondToCall(callTruco(baseState(), 'user'), 'mika', 'accept')
    expect(canCallTruco(accepted, 'user')).toBe(false)
    expect(canCallTruco({ ...accepted, turn: 'mika' }, 'mika')).toBe(true)
  })

  it('Mika folds a weak hand against Truco and raises with a very strong one', () => {
    const weak = baseState({
      phase: 'responding',
      pendingCall: { by: 'user', level: 1 },
      mikaHand: [card('4', 'ouros'), card('5', 'copas'), card('6', 'paus')],
    })
    const folded = mikaRespondToCall(weak)
    expect(folded.handWinner).toBe('user')
    expect(folded.score.user).toBe(1)

    const strong = baseState({
      phase: 'responding',
      pendingCall: { by: 'user', level: 1 },
      mikaHand: [card('Q', 'paus'), card('Q', 'copas'), card('3', 'paus')],
    })
    const raised = mikaRespondToCall(strong)
    expect(raised.pendingCall).toEqual({ by: 'mika', level: 2 })
  })

  it('Mika calls Truco on her turn only with a strong hand', () => {
    const strong = baseState({
      turn: 'mika',
      leader: 'mika',
      mikaHand: [card('Q', 'paus'), card('Q', 'copas'), card('3', 'paus')],
      userHand: [card('4', 'ouros'), card('5', 'copas'), card('6', 'paus')],
    })
    const called = playMikaTurn(strong)
    expect(called.phase).toBe('responding')
    expect(called.pendingCall).toEqual({ by: 'mika', level: 1 })

    const weak = baseState({
      turn: 'mika',
      leader: 'mika',
      mikaHand: [card('4', 'ouros'), card('5', 'copas'), card('6', 'paus')],
      userHand: [card('3', 'paus'), card('2', 'copas'), card('A', 'espadas')],
    })
    const played = playMikaTurn(weak)
    expect(played.pendingCall).toBeUndefined()
    expect(played.bazas).toHaveLength(1)
  })
})

describe('mão de onze, mão de ferro and match end', () => {
  it('opens mão de onze at 11 points, worth 3, letting the user play or run for 1', () => {
    const state = startTrucoRound({ user: 11, mika: 5 })
    expect(state.handMode).toBe('maoDeOnze')
    expect(state.phase).toBe('maoDeOnze')
    expect(state.maoDeOnzePlayer).toBe('user')
    expect(state.stake).toBe(3)
    expect(canCallTruco(state, 'user')).toBe(false)

    const playing = resolveUserMaoDeOnze(state, 'play')
    expect(playing.phase).toBe('playing')
    expect(playing.stake).toBe(3)

    const running = resolveUserMaoDeOnze(state, 'run')
    expect(running.handWinner).toBe('mika')
    expect(running.handPointsAwarded).toBe(1)
    expect(running.score.mika).toBe(6)
    expect(running.phase).toBe('handOver')
  })

  it('auto-decides Mika mão de onze without allowing Truco', () => {
    const state = startTrucoRound({ user: 5, mika: 11 })
    expect(state.handMode).toBe('maoDeOnze')
    expect(canCallTruco(state, 'user')).toBe(false)
    if (state.phase === 'playing') {
      expect(state.stake).toBe(3)
    } else if (state.phase === 'matchOver') {
      // Dealt the two strongest manilhas, she shows the hand and takes the match.
      expect(hasGuaranteedHand(state.mikaHand)).toBe(true)
      expect(state.matchWinner).toBe('mika')
    } else {
      expect(state.phase).toBe('handOver')
      expect(state.handWinner).toBe('user')
      expect(state.score.user).toBe(6)
    }
  })

  it('penalizes calling Truco in mão de onze with 3 points to the opponent', () => {
    const opened = resolveUserMaoDeOnze(startTrucoRound({ user: 11, mika: 5 }), 'play')
    const penalized = callTruco(opened, 'user')
    expect(penalized.handWinner).toBe('mika')
    expect(penalized.handPointsAwarded).toBe(3)
    expect(penalized.score.mika).toBe(8)
    expect(penalized.phase).toBe('handOver')
  })

  it('lets a guaranteed hand (top two manilhas) be shown in mão de onze for the win', () => {
    const opened = startTrucoRound({ user: 11, mika: 5 })
    const strong = {
      ...opened,
      userHand: [card('Q', 'paus'), card('Q', 'copas'), card('4', 'ouros')],
    }
    expect(hasGuaranteedHand(strong.userHand)).toBe(true)
    const won = resolveUserMaoDeOnze(strong, 'show')
    expect(won.handWinner).toBe('user')
    expect(won.handPointsAwarded).toBe(3)
    expect(won.score.user).toBe(12)
    expect(won.matchWinner).toBe('user')
    expect(won.phase).toBe('matchOver')

    const weak = { ...opened, userHand: [card('4', 'ouros'), card('6', 'paus'), card('3', 'espadas')] }
    expect(hasGuaranteedHand(weak.userHand)).toBe(false)
    expect(resolveUserMaoDeOnze(weak, 'show')).toBe(weak)
  })

  it('plays mão de ferro at 11-11 with hidden hands, no Truco and winner takes the match', () => {
    const state = startTrucoRound({ user: 11, mika: 11 })
    expect(state.handMode).toBe('maoDeFerro')
    expect(state.ironHand).toBe(true)
    expect(state.stake).toBe(3)
    expect(state.phase).toBe('playing')
    expect(canCallTruco(state, 'user')).toBe(false)

    const iron = baseState({
      score: { user: 11, mika: 11 },
      stake: 3,
      handMode: 'maoDeFerro',
      ironHand: true,
      userHand: [card('3', 'paus'), card('2', 'copas')],
      mikaHand: [card('A', 'espadas'), card('K', 'paus')],
    })
    const won = playMikaTurn(
      playUserCard(playMikaTurn(playUserCard(iron, card('3', 'paus').id)), card('2', 'copas').id),
    )
    expect(won.handWinner).toBe('user')
    expect(won.score.user).toBe(12)
    expect(won.matchWinner).toBe('user')
    expect(won.phase).toBe('matchOver')
  })

  it('caps the score at 12 and ends the match when a raised hand crosses it', () => {
    const state = baseState({
      score: { user: 10, mika: 5 },
      stake: 3,
      trucoLevel: 1,
      userHand: [card('3', 'paus'), card('2', 'copas')],
      mikaHand: [card('A', 'espadas'), card('K', 'paus')],
    })
    const won = playMikaTurn(
      playUserCard(playMikaTurn(playUserCard(state, card('3', 'paus').id)), card('2', 'copas').id),
    )
    expect(won.score.user).toBe(12)
    expect(won.matchWinner).toBe('user')
    expect(won.phase).toBe('matchOver')
  })

  it('restarts a match at zero with hand 1 and Mika dealing', () => {
    const finished = baseState({ score: { user: 12, mika: 4 }, matchWinner: 'user', phase: 'matchOver' })
    const restarted = restartTrucoMatch(finished)
    expect(restarted.score).toEqual({ user: 0, mika: 0 })
    expect(restarted.handNumber).toBe(1)
    expect(restarted.dealer).toBe('mika')
    expect(restarted.phase).toBe('playing')
  })
})

describe('Mika answering truco in the last trick', () => {
  /** One trick each, and Mika already played her last card: the hand is empty, the table is not. */
  const lastCardOnTable = (mikaCard: TrucoCard) =>
    callTruco(
      baseState({
        userHand: [card('2', 'copas')],
        mikaHand: [],
        bazas: [resolvedTrick('mika'), resolvedTrick('user'), { mikaCard }],
      }),
      'user',
    )

  it('stands by a strong card instead of always running with an empty hand', () => {
    expect(mikaRespondToCall(lastCardOnTable(card('Q', 'paus'))).lastCall?.outcome).toBe('accepted')
  })

  it('still runs when that card is weak', () => {
    expect(mikaRespondToCall(lastCardOnTable(card('5', 'copas'))).lastCall?.outcome).toBe('folded')
  })

  it('does not throw away a hand she is winning', () => {
    const ahead = baseState({
      userHand: [card('2', 'copas'), card('4', 'ouros')],
      mikaHand: [card('A', 'espadas'), card('5', 'paus')],
      bazas: [resolvedTrick('mika')],
    })
    expect(mikaRespondToCall(callTruco(ahead, 'user')).lastCall?.outcome).toBe('accepted')
  })
})
