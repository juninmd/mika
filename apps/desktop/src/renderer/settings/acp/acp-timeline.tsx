import { GlassCard, StatusPill } from '@mika/sdk-ui/settings'
import { CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react'
import { useI18n } from '../../src/hooks/useI18n'
import type { AcpTimelineEntry } from '../../src/lib/acp-session-helpers'
import {
  planStatusVariant,
  statusLabelKey,
  statusVariant,
  structuredText,
  toolContentText,
  toolStatusLabel,
  toolStatusVariant,
} from './acp-view'

function MessageEntry({ text, streaming }: { text: string; streaming?: boolean }) {
  const { t } = useI18n()
  return (
    <div data-testid="acp-message-entry" className="flex justify-start">
      <div className="max-w-[92%] rounded-xl border border-border-subtle bg-surface-raise px-3 py-2">
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-main">{text}</p>
        {streaming && <p className="mt-1 text-caption text-text-subtle">{t('settings.acp.timeline.streaming')}</p>}
      </div>
    </div>
  )
}

function ToolEntry({ entry }: { entry: Extract<AcpTimelineEntry, { type: 'tool' }> }) {
  const { t } = useI18n()
  const input = structuredText(entry.rawInput)
  const output = toolContentText(entry.content)
  return (
    <GlassCard hover={false} className="p-3" data-testid="acp-tool-entry">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-text-main">{entry.title}</p>
        {entry.kind && <span className="text-caption text-text-muted">{entry.kind}</span>}
        <StatusPill variant={toolStatusVariant(entry.status)} label={toolStatusLabel(entry.status, t)} dot />
      </div>
      {input && (
        <details className="mt-2 rounded-lg border border-border-subtle bg-bg-deep/50 p-2">
          <summary className="cursor-pointer text-caption text-text-muted">
            {t('settings.acp.timeline.toolInput')}
          </summary>
          <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap font-mono text-caption text-text-main">
            {input}
          </pre>
        </details>
      )}
      {output && (
        <div className="mt-2">
          <p className="text-caption text-text-muted">{t('settings.acp.timeline.toolOutput')}</p>
          <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded-lg bg-bg-deep/50 p-2 font-mono text-caption text-text-main">
            {output}
          </pre>
        </div>
      )}
    </GlassCard>
  )
}

function PlanIcon({ status }: { status: string }) {
  if (status === 'completed') return <CheckCircle2 size={14} className="text-ok" aria-hidden="true" />
  if (status === 'in_progress') return <Loader2 size={14} className="animate-spin text-warn" aria-hidden="true" />
  if (status === 'failed' || status === 'blocked')
    return <XCircle size={14} className="text-danger" aria-hidden="true" />
  return <Circle size={14} className="text-text-subtle" aria-hidden="true" />
}

function PlanEntry({ entry }: { entry: Extract<AcpTimelineEntry, { type: 'plan' }> }) {
  const { t } = useI18n()
  return (
    <GlassCard hover={false} className="p-3" data-testid="acp-plan-entry">
      <p className="text-micro font-semibold uppercase tracking-[0.12em] text-text-muted">
        {t('settings.acp.timeline.plan')}
      </p>
      <ol className="mt-2 space-y-1.5">
        {entry.entries.map((step) => (
          <li key={`${step.content}-${step.status}`} className="flex items-start gap-2 text-sm text-text-main">
            <span className="mt-0.5 shrink-0">
              <PlanIcon status={step.status} />
            </span>
            <span className={step.status === 'completed' ? 'text-text-muted line-through' : ''}>{step.content}</span>
            <StatusPill variant={planStatusVariant(step.status)} label={step.status} className="ml-auto shrink-0" />
          </li>
        ))}
      </ol>
    </GlassCard>
  )
}

function TimelineEntry({ entry }: { entry: AcpTimelineEntry }) {
  const { t } = useI18n()
  if (entry.type === 'user') {
    return (
      <div data-testid="acp-user-entry" className="flex justify-end">
        <div className="max-w-[92%] rounded-xl border border-accent-rim bg-accent-soft px-3 py-2">
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-text-main">{entry.text}</p>
        </div>
      </div>
    )
  }
  if (entry.type === 'message') return <MessageEntry text={entry.text} streaming={entry.streaming} />
  if (entry.type === 'thought') {
    return (
      <details
        data-testid="acp-thought-entry"
        className="rounded-xl border border-border-subtle bg-surface-raise/50 p-3"
      >
        <summary className="cursor-pointer text-caption font-medium text-text-muted">
          {t('settings.acp.timeline.thought')}
        </summary>
        <p className="mt-2 whitespace-pre-wrap text-caption leading-relaxed text-text-main">{entry.text}</p>
      </details>
    )
  }
  if (entry.type === 'tool') return <ToolEntry entry={entry} />
  if (entry.type === 'plan') return <PlanEntry entry={entry} />
  return (
    <p role="alert" className="rounded-lg border border-danger-rim bg-danger-soft px-3 py-2 text-caption text-danger">
      {entry.message}
    </p>
  )
}

export function AcpTimeline({ entries, status }: { entries: AcpTimelineEntry[]; status: string | undefined }) {
  const { t } = useI18n()
  return (
    <div data-testid="acp-timeline" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
      <div className="flex items-center gap-2">
        <StatusPill variant={statusVariant(status)} label={t(statusLabelKey(status))} dot />
      </div>
      {entries.length === 0 ? (
        <p className="py-8 text-center text-caption text-text-muted">{t('settings.acp.timeline.empty')}</p>
      ) : (
        entries.map((entry) => <TimelineEntry key={entry.id} entry={entry} />)
      )}
    </div>
  )
}
