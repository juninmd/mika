import { AnimatePresence, motion } from 'framer-motion'
import { PartyPopper } from 'lucide-react'
import { memo, useEffect, useState, useSyncExternalStore } from 'react'
import { useI18n } from '../../hooks/useI18n'
import type { Celebration } from '../../lib/festive-calendar'
import { FESTIVE_GREETINGS, FESTIVE_LABELS } from '../../lib/festive-labels'
import { currentCelebration, secondsLeft, subscribeCelebration } from '../../lib/festive-stage'
import { layerStyle } from '../../lib/layer-styles'

/** Gone a second before the big numbers start behind her. */
const HANDS_OVER_AT = 11

/** Turns with the clock itself: a plain interval would slip and skip a number now and then. */
function useSecondsLeft(zero: number): number {
  const [left, setLeft] = useState(() => secondsLeft(zero))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    const tick = () => {
      const now = secondsLeft(zero)
      setLeft(now)
      if (now > 0) timer = setTimeout(tick, (zero - Date.now()) % 1000 || 1000)
    }
    tick()
    return () => clearTimeout(timer)
  }, [zero])
  return left
}

function Clock({ celebration: { date, zero } }: { celebration: Celebration }) {
  const { t } = useI18n()
  const left = useSecondsLeft(zero)
  return (
    <>
      <AnimatePresence>
        {left > HANDS_OVER_AT && (
          <motion.div
            role="timer"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className="flex items-center gap-2 rounded-full border border-accent-rim/40 bg-bg-surface/90 px-4 py-2 text-sm font-semibold text-text-main shadow-xs backdrop-blur-md"
          >
            <PartyPopper aria-hidden="true" size={16} />
            <span>{t(FESTIVE_LABELS[date])}</span>
            <span className="tabular-nums">0:{String(left).padStart(2, '0')}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <span role="status" className="sr-only">
        {left === 0 ? t(FESTIVE_GREETINGS[date]) : ''}
      </span>
    </>
  )
}

/** The last minute before a festive date, in words and numbers; it hands over to the big count behind her. */
export const FestiveCountdown = memo(function FestiveCountdown() {
  const celebration = useSyncExternalStore(subscribeCelebration, currentCelebration)
  return (
    <div
      className="pointer-events-none absolute left-1/2 top-11 -translate-x-1/2 whitespace-nowrap"
      style={layerStyle('hud')}
    >
      {celebration && <Clock key={celebration.zero} celebration={celebration} />}
    </div>
  )
})
