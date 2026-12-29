import { Clock, Paperclip, Pencil, X } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import { withPositionalKeys } from '../../src/lib/positional-keys'
import { ICON_BUTTON } from './acp-styles'
import type { AcpScreen } from './use-acp-screen'

export function AcpQueuedPrompts({ screen }: { screen: AcpScreen }) {
  const { t } = useI18n()
  if (screen.queued.length === 0) return null
  return (
    <ul aria-label={t('settings.acp.composer.queue')} className="mm-stagger mb-2 max-h-40 space-y-1 overflow-y-auto">
      {withPositionalKeys(screen.queued, (request) => request.text).map(
        ({ key, item: { text, images, files } }, index) => (
          <li
            key={key}
            className="flex items-center gap-2 rounded-xl border border-border-subtle bg-bg-surface py-1 pl-3 pr-1 text-caption"
          >
            <Clock size={13} className="shrink-0 text-text-subtle" aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate text-text-muted">{text}</span>
            {images.length + files.length > 0 && (
              <span
                role="img"
                aria-label={`${t('settings.acp.composer.attachments')}: ${images.length + files.length}`}
                className="flex shrink-0 items-center gap-1 text-text-subtle"
              >
                <Paperclip size={13} aria-hidden="true" />
                {images.length + files.length}
              </span>
            )}
            <button
              type="button"
              className={ICON_BUTTON}
              title={t('settings.acp.composer.queueEdit')}
              aria-label={t('settings.acp.composer.queueEdit')}
              onClick={() => screen.editQueued(index)}
            >
              <Pencil size={13} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={ICON_BUTTON}
              title={t('settings.acp.composer.queueRemove')}
              aria-label={t('settings.acp.composer.queueRemove')}
              onClick={() => screen.takeQueued(index)}
            >
              <X size={14} aria-hidden="true" />
            </button>
          </li>
        ),
      )}
    </ul>
  )
}
