import type { MiniGameLevel } from './mini-game-level'
import {
  type CallResponse,
  callStake,
  callTruco,
  canCallTruco,
  foldPoints,
  mikaRespondToCall,
  playMikaCard,
  playMikaTurn,
  respondToCall,
  type TrucoCard,
  type TrucoGameState,
} from './truco-engine'
import { bestMikaCard, mikaOdds } from './truco-odds'

/** `nerve` that never bluffs nor pays to see. */
const CAREFUL = 1
/** On easy she throws a card without thinking in this share of her turns. */
const EASY_SLIP = 0.6
/** On hard: the odds that make her call, and raise a call. */
const CALL_ODDS = 0.65
const RAISE_ODDS = 0.75
const HARD_BLUFF = 0.12
/** Whoever calls tends to hold good cards, so breaking even on paper is not enough to accept. */
const CALLER_EDGE = 0.1

function hardTurn(state: TrucoGameState, nerve: number): TrucoGameState {
  const { card, odds } = bestMikaCard(state)
  const bluffs = state.trucoLevel === 0 && nerve < HARD_BLUFF
  if (canCallTruco(state, 'mika') && (odds >= CALL_ODDS || bluffs)) return callTruco(state, 'mika')
  return playMikaCard(state, card)
}

function hardAnswer(state: TrucoGameState): CallResponse {
  const level = state.pendingCall?.level ?? 1
  const odds = mikaOdds(state)
  if (level < 4 && odds >= RAISE_ODDS) return 'raise'
  const stake = callStake(state.variant, level)
  const breakEven = (stake - foldPoints(state.variant, level)) / (2 * stake)
  return odds >= breakEven + CALLER_EDGE ? 'accept' : 'fold'
}

const isMikaTurn = (state: TrucoGameState) => state.phase === 'playing' && state.turn === 'mika' && !state.pendingCall

/** Mika's turn at a level. `nerve` is one roll from 0 to 1, as in `playMikaTurn`. */
export function playMikaTurnAt(state: TrucoGameState, level: MiniGameLevel, nerve: number): TrucoGameState {
  if (!isMikaTurn(state)) return state
  if (level === 'hard') return hardTurn(state, nerve)
  if (level === 'normal') return playMikaTurn(state, nerve)
  if (nerve >= EASY_SLIP) return playMikaTurn(state, CAREFUL)
  const slip = Math.floor((nerve / EASY_SLIP) * state.mikaHand.length)
  return playMikaCard(state, state.mikaHand[slip] as TrucoCard)
}

export function answerCallAt(state: TrucoGameState, level: MiniGameLevel, nerve: number): TrucoGameState {
  if (state.pendingCall?.by !== 'user') return state
  if (level === 'hard') return respondToCall(state, 'mika', hardAnswer(state))
  return mikaRespondToCall(state, level === 'easy' ? CAREFUL : nerve)
}
