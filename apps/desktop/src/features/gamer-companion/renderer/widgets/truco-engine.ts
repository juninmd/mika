import {
  computeCardPower,
  createDeck,
  getManilhaRank,
  type ManilhaRule,
  type Rank,
  shuffle,
  type TrucoCard,
  type TrucoVariant,
} from './truco-deck'
import {
  EMPTY_TAUNTS,
  type HandMode,
  type HandOutcome,
  type LastCall,
  type PendingCall,
  type Player,
  type TrucoCallLevel,
  type TrucoLevel,
  type TrucoTaunts,
} from './truco-types'

export type { Rank, Suit, TrucoCard, TrucoVariant } from './truco-deck'
export { computeCardPower, createDeck, getManilhaRank, SUIT_COLORS, SUIT_SYMBOLS } from './truco-deck'
export type {
  HandMode,
  HandOutcome,
  LastCall,
  PendingCall,
  Player,
  TrucoCallLevel,
  TrucoLevel,
  TrucoTaunts,
} from './truco-types'

export interface BazaRecord {
  userCard?: TrucoCard
  mikaCard?: TrucoCard
  userHidden?: boolean
  mikaHidden?: boolean
  winner?: HandOutcome
}

export type TrucoPhase = 'playing' | 'responding' | 'maoDeOnze' | 'handOver' | 'matchOver'

export interface TrucoGameState {
  userHand: TrucoCard[]
  mikaHand: TrucoCard[]
  variant: TrucoVariant
  /** Absent in mineiro: its manilhas are fixed cards, not derived from a vira. */
  vira?: TrucoCard
  manilhaRank?: Rank
  score: { user: number; mika: number }
  stake: number
  trucoLevel: TrucoLevel
  bazas: BazaRecord[]
  handWinner?: HandOutcome
  handPointsAwarded: number
  matchWinner?: Player
  currentTaunt?: string
  taunts: TrucoTaunts
  tauntsUnavailable?: boolean
  turn: Player
  leader: Player
  dealer: Player
  handNumber: number
  phase: TrucoPhase
  handMode: HandMode
  ironHand: boolean
  pendingCall?: PendingCall
  lastCall?: LastCall
  maoDeOnzePlayer?: Player
}

export type CallResponse = 'accept' | 'fold' | 'raise'
export type MaoDeOnzeAction = 'play' | 'run' | 'show'

export interface StartTrucoOptions {
  handNumber?: number
  dealer?: Player
}

export const TRUCO_CALL_STAKES: Record<TrucoVariant, Record<TrucoCallLevel, number>> = {
  paulista: { 1: 3, 2: 6, 3: 9, 4: 12 },
  mineiro: { 1: 4, 2: 8, 3: 10, 4: 12 },
}
export const TRUCO_FOLD_POINTS: Record<TrucoVariant, Record<TrucoCallLevel, number>> = {
  paulista: { 1: 1, 2: 3, 3: 6, 4: 9 },
  mineiro: { 1: 2, 2: 4, 3: 8, 4: 10 },
}

export function callStake(variant: TrucoVariant, level: TrucoCallLevel): number {
  return TRUCO_CALL_STAKES[variant][level]
}

export function foldPoints(variant: TrucoVariant, level: TrucoCallLevel): number {
  return TRUCO_FOLD_POINTS[variant][level]
}

const MATCH_TARGET = 12
const OPPONENT: Record<Player, Player> = { user: 'mika', mika: 'user' }
const MIKA_CALL_THRESHOLD: Record<TrucoCallLevel, number> = { 1: 6, 2: 8, 3: 10, 4: 12 }
const MIKA_ACCEPT_THRESHOLD: Record<TrucoCallLevel, number> = { 1: 3, 2: 5, 3: 7, 4: 9 }
const MIKA_RAISE_THRESHOLD: Record<TrucoCallLevel, number> = { 1: 7, 2: 8, 3: 10, 4: Number.POSITIVE_INFINITY }

function opponent(player: Player): Player {
  return OPPONENT[player]
}

function dealHand(variant: TrucoVariant): {
  userHand: TrucoCard[]
  mikaHand: TrucoCard[]
  vira?: TrucoCard
  manilhaRank?: Rank
} {
  const rawDeck = shuffle(createDeck(variant === 'mineiro' ? 'mineiro' : '4'))
  const vira = variant === 'paulista' ? (rawDeck.pop() as TrucoCard) : undefined
  const manilhaRank = vira ? getManilhaRank(vira.rank) : undefined
  const rule: ManilhaRule = manilhaRank ?? 'mineiro'
  // Recompute power/isManilha on the SAME remaining cards (vira removed via pop in paulista).
  const remaining = rawDeck.map((card) => {
    const { power, isManilha } = computeCardPower(card.rank, card.suit, rule)
    return { ...card, power, isManilha }
  })
  return {
    userHand: remaining.slice(0, 3),
    mikaHand: remaining.slice(3, 6),
    vira,
    manilhaRank,
  }
}

function resolveHandMode(score: { user: number; mika: number }, variant: TrucoVariant): HandMode {
  if (variant !== 'paulista') return 'normal'
  if (score.user === 11 && score.mika === 11) return 'maoDeFerro'
  if (score.user === 11 || score.mika === 11) return 'maoDeOnze'
  return 'normal'
}

function pickRandomTaunt(lines: string[]): string | undefined {
  if (!lines || lines.length === 0) return undefined
  return lines[Math.floor(Math.random() * lines.length)]
}

function awardHand(
  state: TrucoGameState,
  handWinner: HandOutcome,
  points: number,
  extra: Partial<TrucoGameState> = {},
): TrucoGameState {
  const score = { ...state.score }
  if (handWinner === 'user') score.user = Math.min(MATCH_TARGET, score.user + points)
  if (handWinner === 'mika') score.mika = Math.min(MATCH_TARGET, score.mika + points)
  const matchWinner = score.user >= MATCH_TARGET ? 'user' : score.mika >= MATCH_TARGET ? 'mika' : undefined
  const currentTaunt =
    handWinner === 'mika'
      ? pickRandomTaunt(state.taunts.winTaunts)
      : handWinner === 'user'
        ? pickRandomTaunt(state.taunts.loseTaunts)
        : state.currentTaunt
  return {
    ...state,
    ...extra,
    score,
    handWinner,
    handPointsAwarded: points,
    matchWinner,
    phase: matchWinner ? 'matchOver' : 'handOver',
    pendingCall: undefined,
    currentTaunt,
  }
}

export function startTrucoRound(
  score = { user: 0, mika: 0 },
  taunts: TrucoTaunts = EMPTY_TAUNTS,
  tauntsUnavailable?: boolean,
  variant: TrucoVariant = 'paulista',
  options: StartTrucoOptions = {},
): TrucoGameState {
  const dealt = dealHand(variant)
  const handNumber = options.handNumber ?? 1
  const dealer = options.dealer ?? 'mika'
  const leader = opponent(dealer)
  const handMode = resolveHandMode(score, variant)
  const base: TrucoGameState = {
    ...dealt,
    variant,
    score: { ...score },
    stake: handMode === 'normal' ? (variant === 'mineiro' ? 2 : 1) : 3,
    trucoLevel: 0,
    bazas: [],
    handNumber,
    dealer,
    leader,
    turn: leader,
    phase: 'playing',
    handMode,
    ironHand: handMode === 'maoDeFerro',
    handPointsAwarded: 0,
    taunts,
    tauntsUnavailable,
  }
  if (handMode === 'normal' || handMode === 'maoDeFerro') return base
  if (score.user === 11) return { ...base, phase: 'maoDeOnze', maoDeOnzePlayer: 'user' }
  const deciding: TrucoGameState = { ...base, phase: 'maoDeOnze', maoDeOnzePlayer: 'mika' }
  if (hasGuaranteedHand(deciding.mikaHand)) return awardHand(deciding, 'mika', deciding.stake)
  if (evaluateHandStrength(deciding.mikaHand) >= 4) return { ...deciding, phase: 'playing' }
  return awardHand(deciding, 'user', 1)
}

export function hasGuaranteedHand(hand: TrucoCard[]): boolean {
  return hand.filter((card) => card.isManilha && card.power >= 13).length >= 2
}

export function startNextHand(state: TrucoGameState): TrucoGameState {
  return startTrucoRound(state.score, state.taunts, state.tauntsUnavailable, state.variant, {
    handNumber: state.handNumber + 1,
    dealer: opponent(state.dealer),
  })
}

export function restartTrucoMatch(state: TrucoGameState): TrucoGameState {
  return startTrucoRound({ user: 0, mika: 0 }, state.taunts, state.tauntsUnavailable, state.variant, {
    handNumber: 1,
    dealer: 'mika',
  })
}

export function resolveUserMaoDeOnze(state: TrucoGameState, action: MaoDeOnzeAction): TrucoGameState {
  if (state.phase !== 'maoDeOnze' || state.maoDeOnzePlayer !== 'user') return state
  if (action === 'play') return { ...state, phase: 'playing' }
  if (action === 'show') {
    if (!hasGuaranteedHand(state.userHand)) return state
    return awardHand(state, 'user', state.stake)
  }
  return awardHand(state, 'mika', 1)
}

function completedBazas(bazas: BazaRecord[]): BazaRecord[] {
  return bazas.filter((baza) => baza.winner !== undefined)
}

export function canConcealCard(state: TrucoGameState): boolean {
  if (state.handMode === 'maoDeFerro') return false
  return completedBazas(state.bazas).length >= 1
}

function isActivePlay(state: TrucoGameState): boolean {
  return state.phase === 'playing' && !state.pendingCall && !state.handWinner && !state.matchWinner
}

export function resolveTrickWinner(baza: BazaRecord): HandOutcome {
  const userPower = baza.userHidden ? -1 : (baza.userCard?.power ?? -1)
  const mikaPower = baza.mikaHidden ? -1 : (baza.mikaCard?.power ?? -1)
  if (userPower > mikaPower) return 'user'
  if (mikaPower > userPower) return 'mika'
  return 'draw'
}

function resolveAfterTwo(bazas: BazaRecord[]): HandOutcome | undefined {
  const first = bazas[0]?.winner
  const second = bazas[1]?.winner
  if (first === 'draw' && second === 'draw') return undefined
  if (first === 'draw') return second
  if (second === 'draw') return first
  return undefined
}

function resolveHandOutcome(bazas: BazaRecord[]): HandOutcome | undefined {
  const completed = completedBazas(bazas).slice(0, 3)
  const userWins = completed.filter((baza) => baza.winner === 'user').length
  const mikaWins = completed.filter((baza) => baza.winner === 'mika').length
  if (userWins === 2) return 'user'
  if (mikaWins === 2) return 'mika'
  if (completed.length === 2) return resolveAfterTwo(completed)
  if (completed.length < 3) return undefined
  if (userWins > mikaWins) return 'user'
  if (mikaWins > userWins) return 'mika'
  const firstDecisive = completed.find((baza) => baza.winner === 'user' || baza.winner === 'mika')
  return firstDecisive?.winner ?? 'draw'
}

function playCard(state: TrucoGameState, player: Player, card: TrucoCard, hidden: boolean): TrucoGameState {
  const isUser = player === 'user'
  const userHand = isUser ? state.userHand.filter((item) => item.id !== card.id) : state.userHand
  const mikaHand = isUser ? state.mikaHand : state.mikaHand.filter((item) => item.id !== card.id)
  const existing = state.bazas[state.bazas.length - 1]
  if (!existing || existing.winner !== undefined) {
    const record: BazaRecord = isUser ? { userCard: card, userHidden: hidden } : { mikaCard: card, mikaHidden: hidden }
    return {
      ...state,
      userHand,
      mikaHand,
      bazas: [...state.bazas, record],
      turn: opponent(player),
    }
  }
  const updated: BazaRecord = isUser
    ? { ...existing, userCard: card, userHidden: hidden }
    : { ...existing, mikaCard: card, mikaHidden: hidden }
  updated.winner = resolveTrickWinner(updated)
  const bazas = [...state.bazas.slice(0, -1), updated]
  const base: TrucoGameState = { ...state, userHand, mikaHand, bazas }
  const outcome = resolveHandOutcome(bazas)
  if (outcome === undefined) {
    const nextLeader = updated.winner === 'draw' ? state.leader : (updated.winner as Player)
    return { ...base, leader: nextLeader, turn: nextLeader }
  }
  if (outcome === 'draw') return awardHand(base, 'draw', 0)
  return awardHand(base, outcome, state.stake)
}

export function playUserCard(state: TrucoGameState, cardId: string, hidden = false): TrucoGameState {
  if (!isActivePlay(state) || state.turn !== 'user') return state
  const card = state.userHand.find((item) => item.id === cardId)
  if (!card) return state
  if (hidden && !canConcealCard(state)) return state
  return playCard(state, 'user', card, hidden)
}

function cardStrength(card: TrucoCard): number {
  if (card.power >= 14) return 4.5
  if (card.power >= 11) return 4
  if (card.power === 10) return 3
  if (card.power === 9) return 2
  if (card.power === 8) return 1.5
  if (card.power === 7) return 1
  if (card.power === 6) return 0.5
  return 0
}

function evaluateHandStrength(hand: TrucoCard[]): number {
  return hand.reduce((total, card) => total + cardStrength(card), 0)
}

/** A won trick is worth a strong card: with it, she only needs one more. */
const WON_TRICK_STRENGTH = 3

/**
 * What Mika still has to win this hand: the cards she holds, the one she just put on the table and
 * the tricks she is ahead. Counting only the hand, she ran from every truco called after her last
 * card, whatever that card was.
 */
function mikaStrength(state: TrucoGameState): number {
  const current = state.bazas[state.bazas.length - 1]
  const onTable = current?.mikaCard && !current.mikaHidden && current.winner === undefined ? [current.mikaCard] : []
  const ahead = state.bazas.reduce((sum, { winner }) => sum + (winner === 'mika' ? 1 : winner === 'user' ? -1 : 0), 0)
  return evaluateHandStrength([...state.mikaHand, ...onTable]) + Math.max(0, ahead) * WON_TRICK_STRENGTH
}

function chooseMikaPlay(state: TrucoGameState): { card: TrucoCard; hidden: boolean } {
  const hand = state.mikaHand
  if (state.handMode === 'maoDeFerro' || hand.length === 1) {
    return { card: hand[0] as TrucoCard, hidden: false }
  }
  const current = state.bazas[state.bazas.length - 1]
  if (!current || current.winner !== undefined) {
    const card = [...hand].sort((a, b) => b.power - a.power)[0] as TrucoCard
    return { card, hidden: false }
  }
  const userValue = current.userHidden ? -1 : (current.userCard?.power ?? -1)
  const winning = hand.filter((card) => card.power > userValue).sort((a, b) => a.power - b.power)
  if (winning.length > 0) return { card: winning[0] as TrucoCard, hidden: false }
  const lowest = [...hand].sort((a, b) => a.power - b.power)[0] as TrucoCard
  const shouldHide = state.handMode === 'normal' && canConcealCard(state) && lowest.power <= 4
  return { card: lowest, hidden: shouldHide }
}

export function canCallTruco(state: TrucoGameState, player: Player): boolean {
  if (state.phase !== 'playing' || state.pendingCall || state.handWinner || state.matchWinner) return false
  if (state.handMode !== 'normal' || state.trucoLevel >= 4 || state.turn !== player) return false
  if (state.trucoLevel === 0) return true
  return state.lastCall?.outcome === 'accepted' && state.lastCall.responder === player
}

export function callTruco(state: TrucoGameState, player: Player): TrucoGameState {
  const forbiddenHand = state.handMode === 'maoDeOnze' || state.handMode === 'maoDeFerro'
  if (forbiddenHand && state.phase === 'playing' && state.turn === player && !state.pendingCall) {
    return awardHand(state, opponent(player), 3)
  }
  if (!canCallTruco(state, player)) return state
  const level = (state.trucoLevel + 1) as TrucoCallLevel
  return { ...state, phase: 'responding', pendingCall: { by: player, level } }
}

function acceptCall(state: TrucoGameState, pending: PendingCall, responder: Player): TrucoGameState {
  const stake = callStake(state.variant, pending.level)
  const lastCall: LastCall = {
    by: pending.by,
    level: pending.level,
    responder,
    outcome: 'accepted',
    points: stake,
  }
  return {
    ...state,
    stake,
    trucoLevel: pending.level,
    pendingCall: undefined,
    phase: 'playing',
    lastCall,
  }
}

function foldCall(state: TrucoGameState, pending: PendingCall, responder: Player): TrucoGameState {
  const points = foldPoints(state.variant, pending.level)
  const lastCall: LastCall = {
    by: pending.by,
    level: pending.level,
    responder,
    outcome: 'folded',
    points,
  }
  return { ...awardHand(state, pending.by, points), lastCall }
}

function raiseCall(state: TrucoGameState, pending: PendingCall, responder: Player): TrucoGameState {
  const level = (pending.level + 1) as TrucoCallLevel
  const lastCall: LastCall = {
    by: pending.by,
    level: pending.level,
    responder,
    outcome: 'raised',
    points: 0,
  }
  return { ...state, phase: 'responding', pendingCall: { by: responder, level }, lastCall }
}

export function respondToCall(state: TrucoGameState, responder: Player, response: CallResponse): TrucoGameState {
  const pending = state.pendingCall
  if (!pending || state.phase !== 'responding' || pending.by === responder) return state
  if (response === 'accept') return acceptCall(state, pending, responder)
  if (response === 'fold') return foldCall(state, pending, responder)
  if (pending.level >= 4) return state
  return raiseCall(state, pending, responder)
}

/** How often she calls truco on a hand that does not deserve it, and pays to see a call she would run from. */
const BLUFF_CHANCE = 0.15
const PAY_TO_SEE_CHANCE = 0.3
/** How far under the line a hand can be and still be worth paying to see. */
const PAY_TO_SEE_MARGIN = 1.5

/** `nerve` is a roll from 0 to 1. The default 1 never bluffs, so a caller has to bring the luck. */
function chooseMikaCallResponse(state: TrucoGameState, level: TrucoCallLevel, nerve: number): CallResponse {
  const strength = mikaStrength(state)
  if (level < 4 && strength >= MIKA_RAISE_THRESHOLD[level]) return 'raise'
  if (strength >= MIKA_ACCEPT_THRESHOLD[level]) return 'accept'
  const isClose = strength > 0 && strength >= MIKA_ACCEPT_THRESHOLD[level] - PAY_TO_SEE_MARGIN
  if (level === 1 && isClose && nerve < PAY_TO_SEE_CHANCE) return 'accept'
  return 'fold'
}

export function mikaRespondToCall(state: TrucoGameState, nerve = 1): TrucoGameState {
  const pending = state.pendingCall
  if (!pending || state.phase !== 'responding' || pending.by !== 'user') return state
  return respondToCall(state, 'mika', chooseMikaCallResponse(state, pending.level, nerve))
}

/** Only the first truco, and only while the hand is still open: later raises are never a bluff. */
function dareToBluff(state: TrucoGameState, nerve: number): boolean {
  const isBehind = state.bazas.some(({ winner }) => winner === 'user')
  return state.trucoLevel === 0 && !isBehind && nerve < BLUFF_CHANCE
}

function shouldMikaCall(state: TrucoGameState, nerve: number): boolean {
  if (!canCallTruco(state, 'mika')) return false
  const nextLevel = (state.trucoLevel + 1) as TrucoCallLevel
  return mikaStrength(state) >= MIKA_CALL_THRESHOLD[nextLevel] || dareToBluff(state, nerve)
}

export function playMikaTurn(state: TrucoGameState, nerve = 1): TrucoGameState {
  if (!isActivePlay(state) || state.turn !== 'mika') return state
  if (shouldMikaCall(state, nerve)) return callTruco(state, 'mika')
  const choice = chooseMikaPlay(state)
  return playCard(state, 'mika', choice.card, choice.hidden)
}
