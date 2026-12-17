import type { TranslationDict } from '@mika/sdk/i18n'
import { AnimatePresence, motion } from 'framer-motion'
import { Zap } from 'lucide-react'
import { memo, useCallback, useEffect, useState } from 'react'
import { type Translate, useI18n } from '../../../../renderer/src/hooks/useI18n'
import { BazaDots, BeanScore, CardView } from './truco-card'
import {
  type CallResponse,
  callTruco,
  canCallTruco,
  canConcealCard,
  hasGuaranteedHand,
  type MaoDeOnzeAction,
  mikaRespondToCall,
  playMikaTurn,
  playUserCard,
  resolveUserMaoDeOnze,
  respondToCall,
  restartTrucoMatch,
  startNextHand,
  TRUCO_CALL_STAKES,
  TRUCO_FOLD_POINTS,
  type TrucoCallLevel,
  type TrucoGameState,
} from './truco-engine'
import { TrucoOverlays } from './truco-overlays'

const CALL_KEYS: Record<TrucoCallLevel, keyof TranslationDict> = {
  1: 'settings.gamerCompanion.truco.callTruco',
  2: 'settings.gamerCompanion.truco.callSeis',
  3: 'settings.gamerCompanion.truco.callNove',
  4: 'settings.gamerCompanion.truco.callDoze',
}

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

function ScoreHeader({ state, t }: { state: TrucoGameState; t: Translate }) {
  return (
    <div className="flex items-start justify-between gap-2 z-10">
      <div className="flex flex-col gap-1.5 rounded-xl border border-border-subtle bg-surface-raise px-3 py-2 backdrop-blur-md">
        <div className="flex items-center gap-3">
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

      <BazaDots bazas={state.bazas} />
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
      {state.tauntsUnavailable && !status && !state.currentTaunt && (
        <p className="z-10 text-center text-caption font-semibold text-text-subtle">
          {t('settings.gamerCompanion.truco.tauntsUnavailable')}
        </p>
      )}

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
            className="pointer-events-none absolute inset-x-0 top-20 z-20 flex justify-center"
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

function MikaHand({ state }: { state: TrucoGameState }) {
  return (
    <div className="flex flex-col items-center gap-1.5 z-10">
      {state.currentTaunt && (
        <motion.div
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          className="max-w-[280px] rounded-full border border-accent-rim/40 bg-accent-soft/60 px-3 py-1 text-center text-xs font-semibold text-accent backdrop-blur-md shadow-md"
        >
          💬 "{state.currentTaunt}"
        </motion.div>
      )}

      <div className="flex gap-2">
        {state.mikaHand.map((card) => (
          <div
            key={card.id}
            className="h-16 w-12 rounded-lg border border-border-subtle bg-surface-raise-strong p-1 shadow-md flex items-center justify-center"
          >
            <Zap size={14} className="text-accent" aria-hidden="true" />
          </div>
        ))}
      </div>
    </div>
  )
}

function ViraPanel({ state, t }: { state: TrucoGameState; t: Translate }) {
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-micro font-bold text-text-muted">{t('settings.gamerCompanion.truco.viraLabel')}</span>
      <motion.div
        key={`${state.handNumber}-${state.vira.id}`}
        initial={{ rotateY: 180, scale: 0.8, opacity: 0.5 }}
        animate={{ rotateY: 0, scale: 0.75, opacity: 1 }}
        transition={{ duration: 0.55 }}
        className="origin-center"
      >
        <CardView card={state.vira} isUser={false} disabled />
      </motion.div>
      <span className="rounded-full bg-surface-raise border border-warn px-2 py-0.5 text-caption font-semibold text-warn">
        {t('settings.gamerCompanion.truco.manilhaLabel')} {state.manilhaRank}
      </span>
      <span className="text-caption font-semibold text-text-muted">
        {t('settings.gamerCompanion.truco.viraTurnedBy', { name: playerName(t, state.dealer) })}
      </span>
    </div>
  )
}

function TableCenter({ state, t, revealHidden }: { state: TrucoGameState; t: Translate; revealHidden: boolean }) {
  const currentBaza = state.bazas[state.bazas.length - 1]
  return (
    <div className="flex items-center gap-4 min-h-[120px] rounded-2xl border border-border-subtle bg-surface-raise/50 p-3 backdrop-blur-sm">
      {currentBaza?.userCard && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-caption font-bold text-info">{t('settings.gamerCompanion.truco.yourCardLabel')}</span>
          <div className="scale-90 origin-center">
            <CardView
              card={currentBaza.userCard}
              isUser={false}
              disabled
              hidden={Boolean(currentBaza.userHidden && !revealHidden)}
            />
          </div>
        </div>
      )}

      {currentBaza?.mikaCard && (
        <div className="flex flex-col items-center gap-1">
          <span className="text-caption font-bold text-accent">{t('settings.gamerCompanion.truco.mikaCardLabel')}</span>
          <div className="scale-90 origin-center">
            <CardView
              card={currentBaza.mikaCard}
              isUser={false}
              disabled
              hidden={Boolean(currentBaza.mikaHidden && !revealHidden)}
            />
          </div>
        </div>
      )}

      {!currentBaza && (
        <div className="text-xs font-bold text-text-muted/60 px-4 py-4 text-center">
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
        {t('settings.gamerCompanion.truco.acceptCall', { points: TRUCO_CALL_STAKES[pending.level] })}
      </button>
      <button
        type="button"
        onClick={() => onRespond('fold')}
        className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-1.5 text-caption font-bold text-danger hover:bg-danger/25 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {t('settings.gamerCompanion.truco.foldCall', {
          name: playerName(t, 'mika'),
          points: TRUCO_FOLD_POINTS[pending.level],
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
  onToggleConceal,
  onCall,
  onRespond,
  onMaoDeOnze,
  onPlayCard,
}: {
  state: TrucoGameState
  t: Translate
  concealNext: boolean
  onToggleConceal: () => void
  onCall: () => void
  onRespond: (response: CallResponse) => void
  onMaoDeOnze: (action: MaoDeOnzeAction) => void
  onPlayCard: (cardId: string) => void
}) {
  const canUserPlay = state.phase === 'playing' && state.turn === 'user' && !state.pendingCall
  const pending = state.pendingCall
  return (
    <div className="flex flex-col items-center gap-1.5 z-10">
      {state.phase === 'maoDeOnze' && state.maoDeOnzePlayer === 'user' && (
        <MaoDeOnzeControls t={t} canShowGuaranteed={hasGuaranteedHand(state.userHand)} onResolve={onMaoDeOnze} />
      )}

      <ResponseControls state={state} t={t} onRespond={onRespond} />

      {state.phase === 'responding' && pending?.by === 'user' && (
        <p className="animate-pulse text-caption font-bold text-text-muted">
          {t('settings.gamerCompanion.truco.mikaThinking')}
        </p>
      )}

      <div className="flex gap-3">
        {state.userHand.map((card) => (
          <CardView
            key={card.id}
            card={card}
            isUser={true}
            hidden={state.ironHand && state.phase === 'playing'}
            disabled={!canUserPlay}
            onClick={() => onPlayCard(card.id)}
          />
        ))}
      </div>

      <PlayControls state={state} t={t} concealNext={concealNext} onToggleConceal={onToggleConceal} onCall={onCall} />
    </div>
  )
}

export const TrucoBoard = memo(function TrucoBoard({ initialState }: { initialState: TrucoGameState }) {
  const { t } = useI18n()
  const [state, setState] = useState<TrucoGameState>(initialState)
  const [concealNext, setConcealNext] = useState(false)

  useEffect(() => {
    setState(initialState)
    setConcealNext(false)
  }, [initialState])

  useEffect(() => {
    const shouldAnswer = state.phase === 'responding' && state.pendingCall?.by === 'user'
    const shouldPlay = state.phase === 'playing' && state.turn === 'mika' && !state.pendingCall
    if (!shouldAnswer && !shouldPlay) return
    const timer = setTimeout(() => {
      setState((prev) => {
        if (prev.phase === 'responding' && prev.pendingCall?.by === 'user') return mikaRespondToCall(prev)
        if (prev.phase === 'playing' && prev.turn === 'mika' && !prev.pendingCall) return playMikaTurn(prev)
        return prev
      })
    }, 850)
    return () => clearTimeout(timer)
  }, [state])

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
  const handleNextHand = useCallback(() => {
    setConcealNext(false)
    setState((prev) => startNextHand(prev))
  }, [])
  const handleRestartMatch = useCallback(() => {
    setConcealNext(false)
    setState((prev) => restartTrucoMatch(prev))
  }, [])

  const revealHidden = Boolean(state.handWinner || state.matchWinner)
  const status = statusText(state, t)
  const pending = state.pendingCall

  return (
    <div className="relative flex h-full min-h-[560px] w-full flex-col justify-between gap-1.5 rounded-2xl border border-border-subtle bg-bg-surface/90 p-3 text-text-main shadow-2xl overflow-hidden select-none">
      <ScoreHeader state={state} t={t} />
      <StatusArea state={state} t={t} status={status} pending={pending} />
      <MikaHand state={state} />
      <div className="my-1 flex items-center justify-center gap-6 z-10">
        <ViraPanel state={state} t={t} />
        <TableCenter state={state} t={t} revealHidden={revealHidden} />
      </div>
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
        onToggleConceal={() => setConcealNext((prev) => !prev)}
        onCall={handleCall}
        onRespond={handleRespond}
        onMaoDeOnze={handleMaoDeOnze}
        onPlayCard={handlePlayCard}
      />
      <TrucoOverlays state={state} handleNextHand={handleNextHand} handleRestartMatch={handleRestartMatch} t={t} />
    </div>
  )
})
