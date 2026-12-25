import type { TranslationDict } from '@mika/sdk/i18n'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { memo, useCallback, useEffect, useRef, useState } from 'react'
import { type Translate, useI18n } from '../../../../renderer/src/hooks/useI18n'
import { MikaBubble, MikaLinesStatus } from './mini-game-bubble'
import type { MiniGameLevel } from './mini-game-level'
import { submitMiniGameResult } from './mini-game-result'
import { CALL_BEATS, handJustEnded, mikaPlayedCard, trucoBeat, trucoResult, waitsForUser } from './truco-beats'
import { BazaDots, BeanScore, CardBack, CardView } from './truco-card'
import {
  type CallResponse,
  callStake,
  callTruco,
  canCallTruco,
  canConcealCard,
  foldPoints,
  hasGuaranteedHand,
  type MaoDeOnzeAction,
  playUserCard,
  resolveUserMaoDeOnze,
  respondToCall,
  restartTrucoMatch,
  startNextHand,
  startTrucoRound,
  type TrucoCallLevel,
  type TrucoGameState,
  type TrucoVariant,
} from './truco-engine'
import { answerCallAt, playMikaTurnAt } from './truco-levels'
import { TrucoOverlays } from './truco-overlays'
import { TrucoStrength } from './truco-strength'
import { TrucoVoiceHint, trucoVoiceMoves, useVoiceMoves, type VoiceMove } from './truco-voice'
import { useHeldCards } from './use-held-cards'
import { type GameRpc, notifyGameError, useMiniGameLines } from './use-mini-game-lines'
import { useSlowPlayer } from './use-slow-player'
import { useTableTool } from './use-table-tool'

const VARIANTS: readonly TrucoVariant[] = ['paulista', 'mineiro']
const CALL_KEYS: Record<TrucoCallLevel, keyof TranslationDict> = {
  1: 'settings.gamerCompanion.truco.callTruco',
  2: 'settings.gamerCompanion.truco.callSeis',
  3: 'settings.gamerCompanion.truco.callNove',
  4: 'settings.gamerCompanion.truco.callDoze',
}
const ARENA_GLOW = {
  backgroundImage:
    'radial-gradient(60% 55% at 12% 100%, color-mix(in oklab, var(--info) 14%, transparent), transparent 70%), radial-gradient(55% 50% at 90% 0%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 70%)',
} as const

function callLabel(t: Translate, level: TrucoCallLevel): string {
  return t(CALL_KEYS[level])
}

function playerName(t: Translate, player: 'user' | 'mika'): string {
  return t(
    player === 'user' ? 'settings.gamerCompanion.truco.scoreYouLabel' : 'settings.gamerCompanion.truco.scoreMikaLabel',
  )
}

function statusText(state: TrucoGameState, t: Translate): string | undefined {
  const pending = state.pendingCall
  if (pending) {
    const raised = state.lastCall?.outcome === 'raised' && state.lastCall.responder === pending.by
    const key = raised ? 'settings.gamerCompanion.truco.callRaised' : 'settings.gamerCompanion.truco.calledBy'
    return t(key, { name: playerName(t, pending.by), call: callLabel(t, pending.level) })
  }
  const last = state.lastCall
  if (last?.outcome === 'accepted') {
    return t('settings.gamerCompanion.truco.callAccepted', {
      name: playerName(t, last.responder),
      points: last.points,
    })
  }
  if (last?.outcome === 'folded') {
    return t('settings.gamerCompanion.truco.callFolded', {
      name: playerName(t, last.responder),
      winner: playerName(t, last.by),
      points: last.points,
    })
  }
  return undefined
}

function VariantSwitch({
  state,
  t,
  onSelect,
}: {
  state: TrucoGameState
  t: Translate
  onSelect: (variant: TrucoVariant) => void
}) {
  return (
    <fieldset className="m-0 flex min-w-0 items-center gap-1 rounded-xl border border-border-subtle bg-surface-raise p-1">
      <legend className="sr-only">{t('settings.gamerCompanion.truco.variantLabel')}</legend>
      {VARIANTS.map((variant) => (
        <button
          key={variant}
          type="button"
          aria-pressed={state.variant === variant}
          onClick={() => onSelect(variant)}
          className={`rounded-lg px-3 py-1 text-caption font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
            state.variant === variant
              ? 'bg-accent-soft text-accent'
              : 'text-text-muted hover:bg-surface-raise-strong hover:text-text-main'
          }`}
        >
          {t(`settings.gamerCompanion.truco.variant.${variant}`)}
        </button>
      ))}
    </fieldset>
  )
}

function ScoreHeader({ state, t }: { state: TrucoGameState; t: Translate }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-surface-raise px-3 py-2 backdrop-blur-md">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1.5">
          <span className="text-micro font-bold uppercase tracking-[0.12em] text-info">
            {t('settings.gamerCompanion.truco.scoreYouLabel')}
          </span>
          <span className="text-xs font-bold tabular-nums text-info">{state.score.user}</span>
          <BeanScore score={state.score.user} tone="user" />
        </div>
        <span className="text-caption font-bold text-text-muted">x</span>
        <div className="flex items-center gap-1.5">
          <span className="text-micro font-bold uppercase tracking-[0.12em] text-accent">
            {t('settings.gamerCompanion.truco.scoreMikaLabel')}
          </span>
          <span className="text-xs font-bold tabular-nums text-accent">{state.score.mika}</span>
          <BeanScore score={state.score.mika} tone="mika" />
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-caption font-semibold text-text-muted">
        <span>{t('settings.gamerCompanion.truco.handLabel', { number: state.handNumber })}</span>
        <span className="opacity-50">·</span>
        <span>{t('settings.gamerCompanion.truco.dealerLabel', { name: playerName(t, state.dealer) })}</span>
        <span className="opacity-50">·</span>
        <span className="text-warn">
          {t('settings.gamerCompanion.truco.stakeLabel')} {state.stake} {t('settings.gamerCompanion.truco.stakeUnit')}
        </span>
      </div>
    </div>
  )
}

function StatusArea({
  state,
  t,
  status,
  pending,
}: {
  state: TrucoGameState
  t: Translate
  status: string | undefined
  pending: TrucoGameState['pendingCall']
}) {
  return (
    <>
      {status && (
        <motion.p
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          className="z-10 self-center rounded-full border border-border-subtle bg-surface-raise/80 px-3 py-0.5 text-center text-caption font-semibold text-text-muted backdrop-blur-md"
        >
          {status}
        </motion.p>
      )}

      <AnimatePresence>
        {pending && (
          <motion.div
            key={`${pending.by}-${pending.level}-${state.bazas.length}`}
            initial={{ opacity: 0, scale: 0.5, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.7 }}
            className="pointer-events-none absolute inset-x-0 top-48 z-20 flex justify-center"
          >
            <span className="rounded-2xl border-2 border-warn/70 bg-bg-surface/90 px-5 py-1.5 text-4xl font-black uppercase tracking-[0.12em] text-warn shadow-2xl backdrop-blur-md">
              {callLabel(t, pending.level)}!
            </span>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}

function MikaHand({ state, line, reduce }: { state: TrucoGameState; line: string | undefined; reduce: boolean }) {
  return (
    <div className="z-10 flex flex-col items-center gap-2">
      <MikaBubble line={line} />
      <div className="flex">
        <AnimatePresence>
          {state.mikaHand.map((card, i) => (
            <motion.div
              key={card.id}
              layout
              initial={reduce ? false : { opacity: 0, y: -60, rotate: 0 }}
              animate={{ opacity: 1, y: 0, rotate: -(i - (state.mikaHand.length - 1) / 2) * 5 }}
              exit={{ opacity: 0, y: 40, scale: 0.8 }}
              className="-mx-2 origin-top scale-75"
            >
              <CardBack />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  )
}

function ViraPanel({ state, t, reduce }: { state: TrucoGameState; t: Translate; reduce: boolean }) {
  if (!state.vira) {
    return (
      <div className="flex flex-col items-center gap-1">
        <span className="rounded-full border border-warn bg-surface-raise px-2 py-0.5 text-caption font-semibold text-warn">
          {t('settings.gamerCompanion.truco.fixedManilhasLabel')}
        </span>
        <span className="text-micro font-bold text-text-muted">
          {t('settings.gamerCompanion.truco.fixedManilhasOrder')}
        </span>
      </div>
    )
  }
  return (
    <motion.div
      key={`${state.handNumber}-${state.vira.id}`}
      initial={reduce ? false : { rotateY: 90, opacity: 0 }}
      animate={{ rotateY: 0, opacity: 1 }}
      transition={{ type: 'spring', stiffness: 260, damping: 22, delay: 0.3 }}
      className="flex flex-col items-center gap-1"
    >
      <span className="text-micro font-bold text-text-muted">{t('settings.gamerCompanion.truco.viraLabel')}</span>
      <div className="scale-75 origin-center">
        <CardView card={state.vira} isUser={false} />
      </div>
      <span className="rounded-full border border-warn bg-surface-raise px-2 py-0.5 text-caption font-semibold text-warn">
        {t('settings.gamerCompanion.truco.manilhaLabel')} {state.manilhaRank}
      </span>
      <span className="text-caption font-semibold text-text-muted">
        {t('settings.gamerCompanion.truco.viraTurnedBy', { name: playerName(t, state.dealer) })}
      </span>
    </motion.div>
  )
}

function TableCenter({ state, t, revealHidden }: { state: TrucoGameState; t: Translate; revealHidden: boolean }) {
  const currentBaza = state.bazas[state.bazas.length - 1]
  return (
    <div className="flex min-h-[150px] min-w-[260px] items-center justify-center gap-6 rounded-3xl border border-border-subtle bg-surface-raise/40 p-4 backdrop-blur-sm">
      {currentBaza?.userCard && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-caption font-bold text-info">{t('settings.gamerCompanion.truco.yourCardLabel')}</span>
          <div className="origin-center -rotate-3">
            <CardView
              card={currentBaza.userCard}
              isUser={false}
              highlight={currentBaza.winner === 'user'}
              dimmed={currentBaza.winner === 'mika'}
              hidden={Boolean(currentBaza.userHidden && !revealHidden)}
            />
          </div>
        </div>
      )}

      {currentBaza?.mikaCard && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-caption font-bold text-accent">{t('settings.gamerCompanion.truco.mikaCardLabel')}</span>
          <div className="origin-center rotate-3">
            <CardView
              card={currentBaza.mikaCard}
              isUser={false}
              highlight={currentBaza.winner === 'mika'}
              dimmed={currentBaza.winner === 'user'}
              hidden={Boolean(currentBaza.mikaHidden && !revealHidden)}
            />
          </div>
        </div>
      )}

      {!currentBaza && (
        <div className="px-6 py-4 text-center text-xs font-bold text-text-muted/70">
          {state.ironHand
            ? t('settings.gamerCompanion.truco.maoDeFerroHint')
            : t('settings.gamerCompanion.truco.playPrompt')}
        </div>
      )}
    </div>
  )
}

function ResponseControls({
  state,
  t,
  onRespond,
}: {
  state: TrucoGameState
  t: Translate
  onRespond: (response: CallResponse) => void
}) {
  const pending = state.pendingCall
  if (pending?.by !== 'mika') return null
  const nextLevel = pending.level < 4 ? ((pending.level + 1) as TrucoCallLevel) : null
  return (
    <div className="z-30 flex flex-wrap items-center justify-center gap-2 rounded-xl border border-warn/60 bg-bg-surface/95 px-3 py-2 shadow-xl backdrop-blur-md">
      <button
        type="button"
        onClick={() => onRespond('accept')}
        className="rounded-lg border border-info-rim bg-info-soft px-3 py-1.5 text-caption font-bold text-info hover:bg-info/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {t('settings.gamerCompanion.truco.acceptCall', { points: callStake(state.variant, pending.level) })}
      </button>
      <button
        type="button"
        onClick={() => onRespond('fold')}
        className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-1.5 text-caption font-bold text-danger hover:bg-danger/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {t('settings.gamerCompanion.truco.foldCall', {
          name: playerName(t, 'mika'),
          points: foldPoints(state.variant, pending.level),
        })}
      </button>
      {nextLevel && (
        <button
          type="button"
          onClick={() => onRespond('raise')}
          className="rounded-lg border border-warn bg-warn/20 px-3 py-1.5 text-caption font-bold text-warn hover:bg-warn/30 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.gamerCompanion.truco.raiseCall', { call: callLabel(t, nextLevel) })}
        </button>
      )}
    </div>
  )
}

function MaoDeOnzeControls({
  t,
  canShowGuaranteed,
  onResolve,
}: {
  t: Translate
  canShowGuaranteed: boolean
  onResolve: (action: MaoDeOnzeAction) => void
}) {
  return (
    <div className="z-30 flex flex-col items-center gap-2 rounded-xl border border-warn/60 bg-bg-surface/95 px-4 py-3 text-center shadow-xl backdrop-blur-md">
      <p className="text-caption font-bold text-warn">{t('settings.gamerCompanion.truco.maoDeOnzePrompt')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button
          type="button"
          onClick={() => onResolve('play')}
          className="rounded-lg border border-info-rim bg-info-soft px-3 py-1.5 text-caption font-bold text-info hover:bg-info/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.gamerCompanion.truco.maoDeOnzePlay')}
        </button>
        <button
          type="button"
          onClick={() => onResolve('run')}
          className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-1.5 text-caption font-bold text-danger hover:bg-danger/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {t('settings.gamerCompanion.truco.maoDeOnzeRun')}
        </button>
        {canShowGuaranteed && (
          <button
            type="button"
            onClick={() => onResolve('show')}
            className="rounded-lg border border-warn bg-warn/20 px-3 py-1.5 text-caption font-bold text-warn hover:bg-warn/30 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t('settings.gamerCompanion.truco.showGuaranteedHand')}
          </button>
        )}
      </div>
    </div>
  )
}

function PlayControls({
  state,
  t,
  concealNext,
  onToggleConceal,
  onCall,
}: {
  state: TrucoGameState
  t: Translate
  concealNext: boolean
  onToggleConceal: () => void
  onCall: () => void
}) {
  const canUserPlay = state.phase === 'playing' && state.turn === 'user' && !state.pendingCall
  const nextCallLevel = state.trucoLevel < 4 ? ((state.trucoLevel + 1) as TrucoCallLevel) : null
  const canUserCall = nextCallLevel !== null && canCallTruco(state, 'user')
  if (state.phase !== 'playing') return null
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="text-caption font-bold text-text-muted">
          {state.turn === 'user'
            ? t('settings.gamerCompanion.truco.turnYou')
            : t('settings.gamerCompanion.truco.turnMika')}
        </span>
        {state.handMode === 'normal' && nextCallLevel && (
          <button
            type="button"
            disabled={!canUserCall}
            onClick={onCall}
            className="rounded-lg border border-warn bg-warn/20 px-3 py-1 text-caption font-bold text-warn hover:bg-warn/30 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-40"
          >
            {callLabel(t, nextCallLevel)}!
          </button>
        )}
        {state.handMode === 'normal' && canConcealCard(state) && (
          <button
            type="button"
            aria-pressed={concealNext}
            disabled={!canUserPlay}
            onClick={onToggleConceal}
            className={`rounded-lg border px-3 py-1 text-caption font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-not-allowed disabled:opacity-40 ${
              concealNext
                ? 'border-accent-rim bg-accent-soft text-accent'
                : 'border-border-subtle bg-surface-raise text-text-muted hover:text-text-main'
            }`}
          >
            {t('settings.gamerCompanion.truco.concealToggle')}
          </button>
        )}
      </div>
      {concealNext && (
        <span className="text-caption font-semibold text-text-muted">
          {t('settings.gamerCompanion.truco.concealHint')}
        </span>
      )}
      {state.turn === 'user' && !state.pendingCall && (
        <span className="text-caption font-bold text-text-muted">{t('settings.gamerCompanion.truco.playHint')}</span>
      )}
    </>
  )
}

function ActionArea({
  state,
  t,
  concealNext,
  reduce,
  onToggleConceal,
  onCall,
  onRespond,
  onMaoDeOnze,
  onPlayCard,
}: {
  state: TrucoGameState
  t: Translate
  concealNext: boolean
  reduce: boolean
  onToggleConceal: () => void
  onCall: () => void
  onRespond: (response: CallResponse) => void
  onMaoDeOnze: (action: MaoDeOnzeAction) => void
  onPlayCard: (cardId: string) => void
}) {
  const canUserPlay = state.phase === 'playing' && state.turn === 'user' && !state.pendingCall
  const pending = state.pendingCall
  return (
    <div className="z-10 flex flex-col items-center gap-3">
      {state.phase === 'maoDeOnze' && state.maoDeOnzePlayer === 'user' && (
        <MaoDeOnzeControls t={t} canShowGuaranteed={hasGuaranteedHand(state.userHand)} onResolve={onMaoDeOnze} />
      )}

      <ResponseControls state={state} t={t} onRespond={onRespond} />

      {state.phase === 'responding' && pending?.by === 'user' && (
        <p className="animate-pulse text-caption font-bold text-text-muted">
          {t('settings.gamerCompanion.truco.mikaThinking')}
        </p>
      )}

      <div className="flex">
        <AnimatePresence>
          {state.userHand.map((card, i) => (
            <motion.div
              key={card.id}
              layout
              initial={reduce ? false : { opacity: 0, y: 70, rotate: 0 }}
              animate={{
                opacity: 1,
                y: 0,
                rotate: (i - (state.userHand.length - 1) / 2) * 5,
                transition: { type: 'spring', stiffness: 260, damping: 22, delay: 0.2 + i * 0.1 },
              }}
              exit={{ opacity: 0, y: -80, scale: 0.85 }}
              className="-mx-1 origin-bottom"
            >
              <CardView
                card={card}
                isUser={true}
                hidden={state.ironHand && state.phase === 'playing'}
                disabled={!canUserPlay}
                onClick={() => onPlayCard(card.id)}
              />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <PlayControls state={state} t={t} concealNext={concealNext} onToggleConceal={onToggleConceal} onCall={onCall} />
    </div>
  )
}

/** These end the hand, and `mini-game:result` makes Mika comment that hand out loud with its real facts. */
const HAND_END_BEATS: ReadonlySet<string> = new Set(['mikaWinsHand', 'userWinsHand', 'mikaFolds', 'userFolds'])

/** Follows the table and gives Mika her side of it: shouts, reactions and the report of each hand. */
function useTrucoTalk(rpc: GameRpc, state: TrucoGameState, t: Translate) {
  const { status, line, react, clear } = useMiniGameLines(
    rpc,
    'truco',
    state.variant,
    t('settings.gamerCompanion.truco.tauntsUnavailable'),
  )
  const prevRef = useRef(state)
  useEffect(() => {
    const prev = prevRef.current
    prevRef.current = state
    if (prev.handNumber !== state.handNumber || prev.variant !== state.variant) clear()
    const beat = trucoBeat(prev, state)
    const call = state.pendingCall
    if (beat) {
      const isShout = call !== undefined && beat === CALL_BEATS[call.level]
      react({
        beat,
        score: state.score,
        aloud: !HAND_END_BEATS.has(beat),
        shout: isShout ? { fallback: `${callLabel(t, call.level)}!` } : undefined,
      })
    }
    const result = handJustEnded(prev, state) ? trucoResult(state) : undefined
    if (!result) return
    void submitMiniGameResult(rpc, result, (err) =>
      notifyGameError(err, t('settings.gamerCompanion.widget.miniGame.resultFailed')),
    )
  }, [rpc, state, t, react, clear])
  useSlowPlayer(waitsForUser(state) ? state : null, () => react({ beat: 'userSlow', score: state.score }))
  return { status, line }
}

export const TrucoBoard = memo(function TrucoBoard({
  initialState,
  level,
  rpc,
}: {
  initialState: TrucoGameState
  level: MiniGameLevel
  rpc: GameRpc
}) {
  const { t } = useI18n()
  const [state, setState] = useState<TrucoGameState>(initialState)
  const [concealNext, setConcealNext] = useState(false)
  const reduce = useReducedMotion() ?? false

  useEffect(() => {
    setState(initialState)
    setConcealNext(false)
  }, [initialState])

  const { status: linesStatus, line } = useTrucoTalk(rpc, state, t)
  useHeldCards(rpc, state.matchWinner ? 0 : state.mikaHand.length)
  const playTool = useTableTool(rpc)
  const shownRef = useRef(state)
  useEffect(() => {
    if (mikaPlayedCard(shownRef.current, state)) playTool('card')
    shownRef.current = state
  }, [state, playTool])

  useEffect(() => {
    const shouldAnswer = state.phase === 'responding' && state.pendingCall?.by === 'user'
    const shouldPlay = state.phase === 'playing' && state.turn === 'mika' && !state.pendingCall
    if (!shouldAnswer && !shouldPlay) return
    const timer = setTimeout(() => {
      const act = shouldAnswer ? answerCallAt : playMikaTurnAt
      const next = act(state, level, Math.random())
      setState((prev) => (prev === state ? next : prev))
    }, 850)
    return () => clearTimeout(timer)
  }, [state, level])

  const handlePlayCard = useCallback(
    (cardId: string) => {
      setState((prev) => playUserCard(prev, cardId, concealNext))
      setConcealNext(false)
    },
    [concealNext],
  )
  const handleCall = useCallback(() => {
    setConcealNext(false)
    setState((prev) => callTruco(prev, 'user'))
  }, [])
  const handleRespond = useCallback((response: CallResponse) => {
    setConcealNext(false)
    setState((prev) => respondToCall(prev, 'user', response))
  }, [])
  const handleMaoDeOnze = useCallback(
    (action: MaoDeOnzeAction) => setState((prev) => resolveUserMaoDeOnze(prev, action)),
    [],
  )
  const handleVoiceMove = useCallback(
    (move: VoiceMove) => {
      const answers = move === 'accept' || move === 'fold'
      if (!answers && state.pendingCall) return handleRespond('raise')
      if (!answers) return handleCall()
      if (state.phase === 'maoDeOnze') return handleMaoDeOnze(move === 'accept' ? 'play' : 'run')
      handleRespond(move)
    },
    [state, handleCall, handleRespond, handleMaoDeOnze],
  )
  const voiceMoves = trucoVoiceMoves(state)
  useVoiceMoves(rpc, voiceMoves, handleVoiceMove)
  const handleNextHand = useCallback(() => {
    setConcealNext(false)
    setState((prev) => startNextHand(prev))
  }, [])
  const handleRestartMatch = useCallback(() => {
    setConcealNext(false)
    setState((prev) => restartTrucoMatch(prev))
  }, [])
  const handleSelectVariant = useCallback((variant: TrucoVariant) => {
    setConcealNext(false)
    setState((prev) => (prev.variant === variant ? prev : startTrucoRound({ user: 0, mika: 0 }, variant)))
  }, [])

  const revealHidden = Boolean(state.handWinner || state.matchWinner)
  const status = statusText(state, t)
  const pending = state.pendingCall

  return (
    <div className="relative flex h-full min-h-[560px] w-full flex-col justify-between gap-2 overflow-hidden rounded-2xl border border-border-subtle bg-gradient-to-b from-bg-surface to-bg-deep p-4 text-text-main shadow-2xl select-none">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={ARENA_GLOW} />
      <div className="z-10 flex flex-wrap items-center justify-between gap-2">
        <ScoreHeader state={state} t={t} />
        <VariantSwitch state={state} t={t} onSelect={handleSelectVariant} />
        <BazaDots bazas={state.bazas} />
      </div>

      <MikaLinesStatus status={linesStatus} />

      <StatusArea state={state} t={t} status={status} pending={pending} />
      <MikaHand state={state} line={line} reduce={reduce} />

      <div className="z-10 flex items-center justify-center gap-6">
        <ViraPanel state={state} t={t} reduce={reduce} />
        <TableCenter state={state} t={t} revealHidden={revealHidden} />
      </div>
      <TrucoStrength
        variant={state.variant}
        manilhaRank={state.manilhaRank}
        hand={state.ironHand ? [] : state.userHand}
      />

      {state.ironHand && (state.phase === 'playing' || state.phase === 'responding') && (
        <p className="z-10 self-center text-center text-caption font-bold text-warn">
          {t('settings.gamerCompanion.truco.maoDeFerroTitle')} {t('settings.gamerCompanion.truco.maoDeFerroHint')}
        </p>
      )}
      {state.handMode === 'maoDeOnze' && state.phase === 'playing' && (
        <p className="z-10 self-center text-center text-caption font-bold text-warn">
          {t('settings.gamerCompanion.truco.maoDeOnzeNotice')}
        </p>
      )}

      <ActionArea
        state={state}
        t={t}
        concealNext={concealNext}
        reduce={reduce}
        onToggleConceal={() => setConcealNext((prev) => !prev)}
        onCall={handleCall}
        onRespond={handleRespond}
        onMaoDeOnze={handleMaoDeOnze}
        onPlayCard={handlePlayCard}
      />
      <TrucoVoiceHint moves={voiceMoves} />
      <TrucoOverlays
        state={state}
        line={line}
        handleNextHand={handleNextHand}
        handleRestartMatch={handleRestartMatch}
        t={t}
      />
    </div>
  )
})
