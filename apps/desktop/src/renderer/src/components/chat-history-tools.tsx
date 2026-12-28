import { AlertCircle, Check, ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { finishedToolLabel } from '../lib/tool-labels'
import { formatToolDetail } from './chat-history-tool-detail'
import type { ChatToolTrace } from './chat-history-utils'

function statusText(tool: ChatToolTrace, t: ReturnType<typeof useI18n>['t']): string {
  if (tool.ok) return ''
  return ` · ${t(tool.stillRunning ? 'shell.history.toolStillRunning' : 'shell.history.toolFailed')}`
}

function ToolStatus({ tool }: { tool: ChatToolTrace }) {
  if (tool.ok) {
    return (
      <span
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-ok-soft text-ok"
        aria-hidden="true"
      >
        <Check className="h-2.5 w-2.5" strokeWidth={3} />
      </span>
    )
  }
  return <AlertCircle className="h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
}

/** What Mika did to produce a reply: compact disclosure pills, details closed until asked for. */
export function ChatHistoryTools({ tools }: { tools: ChatToolTrace[] }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<number | null>(null)
  const baseId = useId()
  return (
    <div data-testid="history-tools" className="mt-2">
      <ul aria-label={t('shell.history.toolsUsed')} className="flex flex-col gap-1.5">
        {tools.map((tool, index) => {
          const detail = formatToolDetail(tool.summary)
          const preview = detail.kind === 'text' ? detail.text.split('\n')[0] : ''
          const failed = !tool.ok
          const expanded = open === index
          return (
            <li key={tool.id} className="min-w-0">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={`${baseId}-${index}`}
                onClick={() => setOpen(expanded ? null : index)}
                className={`flex min-h-8 w-full items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${
                  failed
                    ? 'border-danger-rim/60 bg-danger-soft/60 text-danger hover:bg-danger-soft'
                    : 'border-border-subtle bg-surface-raise/55 text-text-muted hover:border-border-strong hover:bg-surface-raise hover:text-text-main aria-expanded:border-accent-rim/50 aria-expanded:text-accent'
                }`}
              >
                <ToolStatus tool={tool} />
                <span className="shrink-0 text-caption font-medium">{finishedToolLabel(tool.name)}</span>
                {preview && <span className="min-w-0 flex-1 truncate text-micro text-text-muted">{preview}</span>}
                {failed && <span className="shrink-0 text-micro">{statusText(tool, t)}</span>}
                <ChevronDown
                  className={`ml-auto h-3.5 w-3.5 shrink-0 transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <div
                id={`${baseId}-${index}`}
                data-testid="history-tool-detail"
                hidden={!expanded}
                className="mt-1.5 overflow-hidden rounded-lg border border-border-subtle bg-surface-sunken"
              >
                {detail.text ? (
                  <pre
                    className={`max-h-56 overflow-y-auto overflow-x-auto px-3 py-2 font-mono text-micro leading-relaxed text-text-main/90 ${
                      detail.kind === 'json' ? 'whitespace-pre' : 'whitespace-pre-wrap [overflow-wrap:anywhere]'
                    }`}
                  >
                    {detail.text}
                  </pre>
                ) : (
                  <p className="px-3 py-2 text-micro text-text-muted">{t('shell.history.toolNoSummary')}</p>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
