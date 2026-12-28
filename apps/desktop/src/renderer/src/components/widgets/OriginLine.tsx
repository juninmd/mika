import type { WidgetOrigin } from '@mika/sdk/contracts'
import { Plug } from 'lucide-react'
import { useI18n } from '../../hooks/useI18n'

/**
 * Whose card it is. Drawn by the window and not by the server, which could sign as anyone; what the
 * server says about the last click is here too, under its name.
 */
export function OriginLine({ server, state, text }: WidgetOrigin) {
  const { t } = useI18n()
  const said = state === 'busy' ? t('widgets.connector.busy') : text
  return (
    <footer data-origin={state} className="mt-3 border-t border-border-subtle pt-2 text-caption text-text-muted">
      <p className="flex min-w-0 items-center gap-1.5">
        <Plug size={12} aria-hidden="true" className="shrink-0" />
        <span className="truncate">{t('widgets.connector.from', { server })}</span>
      </p>
      {said && <p className={`mt-1 break-words ${state === 'failed' ? 'text-danger' : 'text-text-main'}`}>{said}</p>}
    </footer>
  )
}
