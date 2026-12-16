import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { memo, useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'
import { BazaDots, CardBack, CardView } from './truco-card'
import { playTurn, startTrucoRound, type TrucoGameState, type TrucoVariant } from './truco-engine'
import { TrucoOverlays } from './truco-overlays'
import { type TrucoRpc, useTrucoRoundReport, useTrucoTaunts } from './use-truco-commentary'

const VARIANTS: readonly TrucoVariant[] = ['paulista', 'mineiro']

// Same glow as the iframe games (`minigame_shell.rs`): your side in info, Mika's in accent.
const ARENA_GLOW = {
  backgroundImage:
    'radial-gradient(60% 55% at 12% 100%, color-mix(in oklab, var(--info) 14%, transparent), transparent 70%), radial-gradient(55% 50% at 90% 0%, color-mix(in oklab, var(--accent) 16%, transparent), transparent 70%)',
} as const

type Props = { initialState: TrucoGameState; rpc: TrucoRpc }

export const TrucoBoard = memo(function TrucoBoard({ initialState, rpc }: Props) {
  const { t } = useI18n()
  const [state, setState] = useState<TrucoGameState>(initialState)

  // A new deal keeps the trash talk already written for this match.
  useEffect(() => {
    setState((prev) => ({ ...initialState, taunts: prev.taunts, tauntsUnavailable: prev.tauntsUnavailable }))
  }, [initialState])

  const tauntsLoading = useTrucoTaunts(
    rpc,
    state.variant,
    setState,
    t('settings.gamerCompanion.truco.tauntsUnavailable'),
  )
  useTrucoRoundReport(rpc, state.roundWinner, t('settings.gamerCompanion.widget.miniGame.resultFailed'))

  const handlePlayCard = useCallback((cardId: string) => {
    setState((prev) => playTurn(prev, cardId))
  }, [])

  const handleNextHand = useCallback(() => {
    setState((prev) => startTrucoRound(prev.score, prev.taunts, prev.tauntsUnavailable, prev.variant))
  }, [])

  const handleRestartMatch = useCallback(() => {
    setState((prev) => startTrucoRound({ user: 0, mika: 0 }, prev.taunts, prev.tauntsUnavailable, prev.variant))
  }, [])

  const handleSelectVariant = useCallback((variant: TrucoVariant) => {
    setState((prev) =>
      prev.variant === variant
        ? prev
        : startTrucoRound({ user: 0, mika: 0 }, prev.taunts, prev.tauntsUnavailable, variant),
    )
  }, [])

  const reduce = useReducedMotion()
  const currentBaza = state.bazas[state.bazas.length - 1]
  const locked = Boolean(state.roundWinner || state.matchWinner)
  const spring = { type: 'spring', stiffness: 260, damping: 22 } as const
  const fan = (i: number, n: number) => (i - (n - 1) / 2) * 5

  return (
    <div className="relative flex h-full min-h-[520px] w-full flex-col justify-between gap-3 overflow-hidden rounded-2xl border border-border-subtle bg-gradient-to-b from-bg-surface to-bg-deep p-4 text-text-main shadow-2xl select-none">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0" style={ARENA_GLOW} />
      <div className="z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 rounded-xl border border-border-subtle bg-surface-raise px-3 py-1.5 backdrop-blur-md">
          <div className="text-xs font-semibold tabular-nums">
            <span className="font-bold text-info">{t('settings.gamerCompanion.truco.scoreYouLabel')} </span>
            <motion.span
              key={`u${state.score.user}`}
              initial={reduce ? false : { scale: 1.6 }}
              animate={{ scale: 1 }}
              className="inline-block font-bold text-info"
            >
              {state.score.user}
            </motion.span>
            <span className="mx-1.5 opacity-40">x</span>
            <motion.span
              key={`m${state.score.mika}`}
              initial={reduce ? false : { scale: 1.6 }}
              animate={{ scale: 1 }}
              className="inline-block font-bold text-accent"
            >
              {state.score.mika}
            </motion.span>
            <span className="font-bold text-accent"> {t('settings.gamerCompanion.truco.scoreMikaLabel')}</span>
          </div>
          <div className="h-3 w-px bg-surface-raise-strong" />
          <div className="text-caption font-bold text-warn">
            {t('settings.gamerCompanion.truco.stakeLabel')} {state.stake} {t('settings.gamerCompanion.truco.stakeUnit')}
          </div>
        </div>

        <fieldset className="m-0 flex min-w-0 items-center gap-1 rounded-xl border border-border-subtle bg-surface-raise p-1">
          <legend className="sr-only">{t('settings.gamerCompanion.truco.variantLabel')}</legend>
          {VARIANTS.map((variant) => (
            <button
              key={variant}
              type="button"
              aria-pressed={state.variant === variant}
              onClick={() => handleSelectVariant(variant)}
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

        <BazaDots bazas={state.bazas} />
      </div>

      {state.tauntsUnavailable && (
        <p className="z-10 text-center text-caption font-semibold text-text-subtle" role="status">
          {t(
            tauntsLoading
              ? 'settings.gamerCompanion.truco.tauntsLoading'
              : 'settings.gamerCompanion.truco.tauntsUnavailable',
          )}
        </p>
      )}

      <div className="z-10 flex flex-col items-center gap-2">
        <AnimatePresence>
          {state.currentTaunt && (
            <motion.div
              key={state.currentTaunt}
              initial={{ opacity: 0, y: 6, scale: 0.9 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              className="max-w-[300px] rounded-full border border-accent-rim/40 bg-accent-soft/60 px-3 py-1 text-center text-xs font-semibold text-accent shadow-md backdrop-blur-md"
            >
              💬 "{state.currentTaunt}"
            </motion.div>
          )}
        </AnimatePresence>
        <div className="flex">
          <AnimatePresence>
            {state.mikaHand.map((card, i) => (
              <motion.div
                key={card.id}
                layout
                initial={reduce ? false : { opacity: 0, y: -60, rotate: 0 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  rotate: -fan(i, state.mikaHand.length),
                  transition: { ...spring, delay: i * 0.08 },
                }}
                exit={{ opacity: 0, y: 40, scale: 0.8 }}
                className="-mx-2 origin-top scale-75"
              >
                <CardBack />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      <div className="z-10 flex items-center justify-center gap-6">
        {state.vira ? (
          <motion.div
            key={state.vira.id}
            initial={reduce ? false : { rotateY: 90, opacity: 0 }}
            animate={{ rotateY: 0, opacity: 1 }}
            transition={{ ...spring, delay: 0.3 }}
            className="flex flex-col items-center gap-1"
          >
            <span className="text-micro font-bold text-text-muted">{t('settings.gamerCompanion.truco.viraLabel')}</span>
            <div className="scale-75 origin-center">
              <CardView card={state.vira} isUser={false} />
            </div>
            <span className="rounded-full border border-warn bg-surface-raise px-2 py-0.5 text-caption font-semibold text-warn">
              {t('settings.gamerCompanion.truco.manilhaLabel')} {state.manilhaRank}
            </span>
          </motion.div>
        ) : (
          <div className="flex flex-col items-center gap-1">
            <span className="rounded-full border border-warn bg-surface-raise px-2 py-0.5 text-caption font-semibold text-warn">
              {t('settings.gamerCompanion.truco.fixedManilhasLabel')}
            </span>
            <span className="text-micro font-bold text-text-muted">
              {t('settings.gamerCompanion.truco.fixedManilhasOrder')}
            </span>
          </div>
        )}

        <div className="flex min-h-[150px] min-w-[260px] items-center justify-center gap-6 rounded-3xl border border-border-subtle bg-surface-raise/40 p-4 backdrop-blur-sm">
          <AnimatePresence mode="wait">
            {currentBaza?.userCard && currentBaza.mikaCard ? (
              <motion.div
                key={`baza-${state.bazas.length}`}
                className="flex items-center gap-6"
                exit={{ opacity: 0, transition: { duration: 0.15 } }}
              >
                <motion.div
                  initial={reduce ? false : { y: 120, opacity: 0, rotate: -12 }}
                  animate={{ y: 0, opacity: 1, rotate: -3 }}
                  transition={spring}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="text-caption font-bold text-info">
                    {t('settings.gamerCompanion.truco.yourCardLabel')}
                  </span>
                  <CardView
                    card={currentBaza.userCard}
                    isUser={false}
                    highlight={currentBaza.winner === 'user'}
                    dimmed={currentBaza.winner === 'mika'}
                  />
                </motion.div>
                <motion.div
                  initial={reduce ? false : { y: -120, opacity: 0, rotate: 12 }}
                  animate={{ y: 0, opacity: 1, rotate: 3 }}
                  transition={{ ...spring, delay: 0.45 }}
                  className="flex flex-col items-center gap-1"
                >
                  <span className="text-caption font-bold text-accent">
                    {t('settings.gamerCompanion.truco.mikaCardLabel')}
                  </span>
                  <CardView
                    card={currentBaza.mikaCard}
                    isUser={false}
                    highlight={currentBaza.winner === 'mika'}
                    dimmed={currentBaza.winner === 'user'}
                  />
                </motion.div>
              </motion.div>
            ) : (
              <motion.div
                key="prompt"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="px-6 py-4 text-xs font-bold text-text-muted/70"
              >
                {t('settings.gamerCompanion.truco.playPrompt')}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <div className="z-10 flex flex-col items-center gap-3">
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
                  rotate: fan(i, state.userHand.length),
                  transition: { ...spring, delay: 0.2 + i * 0.1 },
                }}
                exit={{ opacity: 0, y: -80, scale: 0.85 }}
                className="-mx-1 origin-bottom"
              >
                <CardView card={card} isUser disabled={locked} onClick={() => handlePlayCard(card.id)} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
        <span className="text-caption font-bold text-text-muted">{t('settings.gamerCompanion.truco.playHint')}</span>
      </div>

      <TrucoOverlays state={state} handleNextHand={handleNextHand} handleRestartMatch={handleRestartMatch} t={t} />
    </div>
  )
})
