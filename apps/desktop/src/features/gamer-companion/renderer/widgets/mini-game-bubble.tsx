import { AnimatePresence, motion } from 'framer-motion'
import { useI18n } from '../../../../renderer/src/hooks/useI18n'

export function MikaBubble({ line }: { line: string | undefined }) {
  return (
    <div aria-live="polite" className="flex min-h-7 justify-center">
      <AnimatePresence mode="wait">
        {line && (
          <motion.p
            key={line}
            initial={{ opacity: 0, y: 6, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0 }}
            className="max-w-sm rounded-2xl border border-accent-rim/40 bg-accent-soft/60 px-3 py-1 text-center text-xs font-semibold text-accent shadow-md backdrop-blur-md"
          >
            💬 "{line}"
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  )
}

export function MikaLinesStatus({ status }: { status: 'loading' | 'ready' | 'unavailable' }) {
  const { t } = useI18n()
  if (status === 'ready') return null
  return (
    <p className="z-10 text-center text-caption font-semibold text-text-subtle" role="status">
      {t(
        status === 'loading'
          ? 'settings.gamerCompanion.truco.tauntsLoading'
          : 'settings.gamerCompanion.truco.tauntsUnavailable',
      )}
    </p>
  )
}
