import { createDeck, shuffle, type TrucoCard } from './truco-deck'
import { playMikaCard, playUserCard, type TrucoGameState } from './truco-engine'

const SAMPLES = 60

const face = (card: TrucoCard): string => `${card.rank}-${card.suit}`

/** Every card Mika has not seen. A card the user played face down is still unknown to her. */
function unseenCards(state: TrucoGameState): TrucoCard[] {
  const played = state.bazas.flatMap(({ userCard, mikaCard, userHidden }) => [
    userHidden ? undefined : userCard,
    mikaCard,
  ])
  const seen = [state.vira, ...state.mikaHand, ...played].flatMap((card) => (card ? [face(card)] : []))
  return createDeck(state.manilhaRank ?? 'mineiro').filter((card) => !seen.includes(face(card)))
}

/** 1 when Mika wins the hand with best play on both sides, 0 when she loses it, a half for a draw. */
function playOut(state: TrucoGameState): number {
  if (state.handWinner) return { mika: 1, draw: 0.5, user: 0 }[state.handWinner]
  if (state.turn === 'mika') return Math.max(...state.mikaHand.map((card) => playOut(playMikaCard(state, card))))
  return Math.min(...state.userHand.map((card) => playOut(playUserCard(state, card.id))))
}

/** Hands the user may be holding. Only how many cards are left is read from the real one. */
function possibleTables(state: TrucoGameState): TrucoGameState[] {
  const unseen = unseenCards(state)
  const open: TrucoGameState = { ...state, phase: 'playing', pendingCall: undefined }
  return Array.from({ length: SAMPLES }, () => ({
    ...open,
    userHand: shuffle(unseen).slice(0, state.userHand.length),
  }))
}

const average = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length

/** Her chance of winning the hand from here, without looking at the user's cards. */
export function mikaOdds(state: TrucoGameState): number {
  return average(possibleTables(state).map(playOut))
}

/** The card that wins most often; between equals, the weakest, to keep the strong ones. */
export function bestMikaCard(state: TrucoGameState): { card: TrucoCard; odds: number } {
  const tables = possibleTables(state)
  const rated = [...state.mikaHand]
    .sort((a, b) => a.power - b.power)
    .map((card) => ({ card, odds: average(tables.map((table) => playOut(playMikaCard(table, card)))) }))
  return rated.reduce((best, option) => (option.odds > best.odds ? option : best))
}
