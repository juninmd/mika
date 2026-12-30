import { AudioLines, Mic, X } from 'lucide-react'
import { memo } from 'react'
import { useI18n } from '../../hooks/useI18n'
import { layerStyle } from '../../lib/layer-styles'
import { useVoiceTurnStore } from '../../store/useVoiceTurnStore'
import type { HudRect } from './hud-layout'

const DISMISS_BUTTON =
  '-mr-1 -mt-1 flex size-7 shrink-0 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** Persistent HUD chips explaining a TTS provider fallback and what Mika heard on barge-in. */
export const VoiceTurnNotice = memo(function VoiceTurnNotice({ anchor }: { anchor: HudRect }) {
  const { t } = useI18n()
  const fallback = useVoiceTurnStore((s) => s.fallback)
  const interruption = useVoiceTurnStore((s) => s.interruption)
  const dismissFallback = useVoiceTurnStore((s) => s.dismissFallback)
  const dismissInterruption = useVoiceTurnStore((s) => s.dismissInterruption)

  if (!fallback && !interruption) return null

  return (
    <section
      data-testid="voice-turn-notice"
      aria-label={t('shell.voice.turnAria')}
      aria-live="polite"
      aria-atomic="false"
      className="pointer-events-none fixed flex flex-col items-end justify-end gap-2"
      style={layerStyle('overlay', { left: anchor.x, top: anchor.y, width: anchor.width, height: anchor.height })}
    >
      {fallback && (
        <div
          role="status"
          data-testid="voice-turn-fallback"
          className="hud-glass-strong pointer-events-auto flex w-full items-start gap-2 rounded-2xl border border-warn-rim/60 p-2.5 text-text-main shadow-lg"
        >
          <AudioLines aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-warn" />
          <p className="min-w-0 flex-1 break-words text-caption leading-snug [overflow-wrap:anywhere]">
            {t('shell.voice.fallback.notice', {
              requestedProvider: fallback.requestedProvider,
              actualProvider: fallback.actualProvider,
              reason: fallback.reason ?? t('shell.voice.fallback.unknownReason'),
            })}
          </p>
          <button
            type="button"
            onClick={dismissFallback}
            aria-label={t('shell.voice.fallback.dismiss')}
            title={t('shell.voice.fallback.dismiss')}
            data-testid="voice-turn-fallback-dismiss"
            className={DISMISS_BUTTON}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      )}

      {interruption && (
        <div
          role="status"
          data-testid="voice-turn-interruption"
          className="hud-glass-strong pointer-events-auto flex w-full items-start gap-2 rounded-2xl border border-accent-rim/50 p-2.5 text-text-main shadow-lg"
        >
          <Mic aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-accent" />
          <p className="min-w-0 flex-1 break-words text-caption leading-snug [overflow-wrap:anywhere]">
            {t('shell.voice.interruptedHeard', { transcript: interruption.transcript })}
          </p>
          <button
            type="button"
            onClick={dismissInterruption}
            aria-label={t('shell.voice.interruption.dismiss')}
            title={t('shell.voice.interruption.dismiss')}
            data-testid="voice-turn-interruption-dismiss"
            className={DISMISS_BUTTON}
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </div>
      )}
    </section>
  )
})
