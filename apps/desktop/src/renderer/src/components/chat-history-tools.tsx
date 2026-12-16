import { useId, useState } from 'react'
import { useI18n } from '../hooks/useI18n'
import { getFriendlyToolLabel } from '../lib/tool-labels'
import type { ChatToolTrace } from './chat-history-utils'

// The labels are written for the live "working on it" status; under a finished reply the dots read wrong.
const chipLabel = (name: string) => getFriendlyToolLabel(name).replace(/(\.\.\.|…)$/, '')

/** What Mika did to produce a reply: one chip per tool, the stored summary on demand. */
export function ChatHistoryTools({ tools }: { tools: ChatToolTrace[] }) {
  const { t } = useI18n()
  const [open, setOpen] = useState<number | null>(null)
  const baseId = useId()
  return (
    <div data-testid="history-tools" className="mt-2">
      <ul aria-label={t('shell.history.toolsUsed')} className="flex flex-wrap gap-1.5">
        {tools.map((tool, index) => (
          <li key={tool.id}>
            <button
              type="button"
              aria-expanded={open === index}
              aria-controls={`${baseId}-${index}`}
              onClick={() => setOpen(open === index ? null : index)}
              className={`min-h-8 rounded-full border px-2.5 py-1 text-caption font-medium transition focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none ${
                tool.ok
                  ? 'border-border-subtle bg-surface-raise text-text-muted hover:text-text-main aria-expanded:border-accent-rim aria-expanded:text-accent'
                  : 'border-danger-rim bg-danger-soft text-danger'
              }`}
            >
              {chipLabel(tool.name)}
              {!tool.ok && ` · ${t('shell.history.toolFailed')}`}
            </button>
          </li>
        ))}
      </ul>
      {tools.map((tool, index) => (
        <p
          key={`${tool.id}-detail`}
          id={`${baseId}-${index}`}
          hidden={open !== index}
          className="mt-1.5 rounded-lg bg-surface-sunken px-2.5 py-1.5 text-caption text-text-muted break-words"
        >
          {tool.summary || t('shell.history.toolNoSummary')}
        </p>
      ))}
    </div>
  )
}
