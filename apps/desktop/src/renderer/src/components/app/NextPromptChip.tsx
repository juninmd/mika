import { SPRING } from '@mika/sdk-ui/settings'
import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'

export function NextPromptChip({
  suggestion,
  onSend,
  onDismiss,
}: {
  suggestion: string
  onSend: () => void
  onDismiss: () => void
}) {
  const { t } = useI18n()
  const sendLabel = t('shell.composer.nextPrompt.send')
  const dismissLabel = t('shell.composer.nextPrompt.dismiss')
  return (
    <motion.div
      data-testid="next-prompt-chip"
      role="status"
      aria-live="polite"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING.soft}
      className="mb-2 flex items-center gap-2 rounded-xl border border-accent-rim bg-accent-soft/60 px-3 py-2 backdrop-blur-md"
    >
      <div className="min-w-0 flex-1">
        <span className="block text-micro font-semibold uppercase tracking-[0.12em] text-text-muted">
          {t('shell.composer.nextPrompt.eyebrow')}
        </span>
        <span
          className="block truncate text-caption text-text-main"
          title={t('shell.composer.suggestionHint', { text: suggestion })}
        >
          {suggestion}
        </span>
        <span className="sr-only">{t('shell.composer.suggestionHint', { text: suggestion })}</span>
      </div>
      <button
        type="button"
        onClick={onSend}
        aria-label={sendLabel}
        title={sendLabel}
        className="inline-flex min-h-7 shrink-0 items-center rounded-full border border-accent-rim bg-accent-soft px-3 py-1 text-caption font-semibold leading-none text-text-main transition-colors duration-150 hover:bg-accent/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        {sendLabel}
      </button>
      <button
        type="button"
        onClick={onDismiss}
        aria-label={dismissLabel}
        title={dismissLabel}
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-150 hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </motion.div>
  )
}
