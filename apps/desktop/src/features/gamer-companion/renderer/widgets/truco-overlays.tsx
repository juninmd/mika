import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Trophy } from 'lucide-react'
import type { Translate } from '../../../../renderer/src/hooks/useI18n'
import type { TrucoGameState } from './truco-engine'

const SPARK_TONES = ['bg-info', 'bg-accent', 'bg-warn', 'bg-ok'] as const
const SPARKS = Array.from({ length: 24 }, (_, i) => {
  const angle = (i / 24) * Math.PI * 2
  const dist = 110 + (i % 3) * 45
  return { id: `spark-${i}`, x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, tone: SPARK_TONES[i % 4] }
})

// Same spark burst the iframe games fire on a win (`minigame_shell.rs`), so the four games feel alike.
function WinSparks() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
      {SPARKS.map((spark) => (
        <motion.span
          key={spark.id}
          className={`absolute size-2 rounded-full ${spark.tone}`}
          initial={{ x: 0, y: 0, opacity: 1, scale: 1 }}
          animate={{ x: spark.x, y: spark.y, opacity: 0, scale: 0.4 }}
          transition={{ duration: 1.1, delay: 1.15, ease: [0.15, 0.7, 0.3, 1] }}
        />
      ))}
    </div>
  )
}

export function TrucoOverlays({
  state,
  handleNextHand,
  handleRestartMatch,
  t,
}: {
  state: TrucoGameState
  handleNextHand: () => void
  handleRestartMatch: () => void
  t: Translate
}) {
  const reduce = useReducedMotion()
  const enter = reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9 }
  const handOver = state.handWinner !== undefined && !state.matchWinner
  const handIsDraw = state.handWinner === 'draw'
  return (
    <AnimatePresence>
      {handOver && (
        <motion.div
          initial={enter}
          animate={{ opacity: 1, scale: 1, transition: { delay: 1.1 } }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-bg-surface/95 p-6 backdrop-blur-md text-center"
        >
          <div className="text-2xl font-semibold mb-1">
            {handIsDraw
              ? t('settings.gamerCompanion.truco.handTied')
              : state.handWinner === 'user'
                ? t('settings.gamerCompanion.truco.roundWinUser')
                : t('settings.gamerCompanion.truco.roundWinMika')}
          </div>
          {!handIsDraw && (
            <div className="text-xs font-semibold text-text-muted mb-4">
              +{state.handPointsAwarded} {t('settings.gamerCompanion.truco.pointsToLabel')}{' '}
              {state.handWinner === 'user'
                ? t('settings.gamerCompanion.truco.recipientYou')
                : t('settings.gamerCompanion.truco.recipientMika')}
            </div>
          )}
          {state.currentTaunt && (
            <p className="mb-4 max-w-[320px] text-sm font-semibold text-accent">💬 "{state.currentTaunt}"</p>
          )}
          <button
            type="button"
            onClick={handleNextHand}
            className="rounded-xl border border-info-rim bg-info-soft px-5 py-2.5 text-xs font-semibold text-info hover:bg-info/25 shadow-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t('settings.gamerCompanion.truco.nextHandButton')}
          </button>
        </motion.div>
      )}

      {state.matchWinner && (
        <motion.div
          initial={enter}
          animate={{ opacity: 1, scale: 1, transition: { delay: 1.1 } }}
          exit={{ opacity: 0 }}
          className="absolute inset-0 z-40 flex flex-col items-center justify-center bg-bg-surface/95 p-6 backdrop-blur-lg text-center"
        >
          {state.matchWinner === 'user' && !reduce && <WinSparks />}
          <Trophy size={48} className="text-warn mb-3 motion-safe:animate-bounce" aria-hidden="true" />
          <div className="text-2xl font-semibold mb-1 text-warn">
            {state.matchWinner === 'user'
              ? t('settings.gamerCompanion.truco.matchWinUser')
              : t('settings.gamerCompanion.truco.matchWinMika')}
          </div>
          <div className="text-sm tabular-nums font-bold text-text-muted mb-6">
            {t('settings.gamerCompanion.truco.finalScoreLabel')} {t('settings.gamerCompanion.truco.scoreYouLabel')}{' '}
            {state.score.user} x {state.score.mika} {t('settings.gamerCompanion.truco.scoreMikaLabel')}
          </div>
          <button
            type="button"
            onClick={handleRestartMatch}
            className="rounded-xl border border-warn bg-warn/20 px-6 py-3 text-sm font-semibold text-warn hover:bg-warn/30 shadow-2xl transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {t('settings.gamerCompanion.truco.rematchButton')}
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
