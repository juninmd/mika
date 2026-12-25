import type { TrucoCallLevel, TrucoGameState } from './truco-engine'

export type TrucoCallBeat = 'callTruco' | 'callSeis' | 'callNove' | 'callDoze'
export type TrucoBeat =
  | TrucoCallBeat
  | 'mikaAccepts'
  | 'mikaFolds'
  | 'userFolds'
  | 'mikaWinsTrick'
  | 'userWinsTrick'
  | 'mikaWinsHand'
  | 'userWinsHand'

export const CALL_BEATS: Record<TrucoCallLevel, TrucoCallBeat> = {
  1: 'callTruco',
  2: 'callSeis',
  3: 'callNove',
  4: 'callDoze',
}

export function handJustEnded(prev: TrucoGameState, next: TrucoGameState): boolean {
  if (!next.handWinner) return false
  // A mão de onze can be decided on the deal: two hands in a row end with no open one in between.
  return !prev.handWinner || prev.handNumber !== next.handNumber
}

function foldedBy(state: TrucoGameState): 'mikaFolds' | 'userFolds' | undefined {
  if (state.lastCall?.outcome !== 'folded') return undefined
  return state.lastCall.responder === 'mika' ? 'mikaFolds' : 'userFolds'
}

function endingBeat(state: TrucoGameState): TrucoBeat | undefined {
  if (state.handWinner === 'draw') return undefined
  return foldedBy(state) ?? (state.handWinner === 'mika' ? 'mikaWinsHand' : 'userWinsHand')
}

function trickBeat(prev: TrucoGameState, next: TrucoGameState): TrucoBeat | undefined {
  const winner = next.bazas.at(-1)?.winner
  const wasOpen = prev.bazas[next.bazas.length - 1]?.winner === undefined
  if (!wasOpen || !winner || winner === 'draw') return undefined
  return winner === 'mika' ? 'mikaWinsTrick' : 'userWinsTrick'
}

/** What just happened on the table that Mika would react to, from the state before and after a move. */
export function trucoBeat(prev: TrucoGameState, next: TrucoGameState): TrucoBeat | undefined {
  if (prev === next) return undefined
  const call = next.pendingCall
  if (call && call !== prev.pendingCall) return call.by === 'mika' ? CALL_BEATS[call.level] : undefined
  if (handJustEnded(prev, next)) return endingBeat(next)
  const accepted = next.lastCall !== prev.lastCall && next.lastCall?.outcome === 'accepted'
  if (accepted) return next.lastCall?.responder === 'mika' ? 'mikaAccepts' : undefined
  return trickBeat(prev, next)
}

/** A card left her hand for the table; a new deal changes the count too, and is not a play. */
export function mikaPlayedCard(prev: TrucoGameState, next: TrucoGameState): boolean {
  return prev.handNumber === next.handNumber && next.mikaHand.length < prev.mikaHand.length
}

/** The table is stopped until the user plays a card or answers. */
export function waitsForUser(state: TrucoGameState): boolean {
  if (state.phase === 'playing') return state.turn === 'user'
  if (state.phase === 'responding') return state.pendingCall?.by === 'mika'
  return state.phase === 'maoDeOnze' && state.maoDeOnzePlayer === 'user'
}

/** How a finished hand is told to the backend, whose comment is about this very hand. */
export function trucoResult(state: TrucoGameState) {
  if (!state.handWinner || state.handWinner === 'draw') return undefined
  return {
    game: 'truco' as const,
    result: state.handWinner === 'user' ? ('win' as const) : ('lose' as const),
    score: state.score,
    ending: foldedBy(state),
    matchOver: Boolean(state.matchWinner),
  }
}
