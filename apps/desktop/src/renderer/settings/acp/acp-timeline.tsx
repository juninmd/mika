import { formatLocalDuration } from '@mika/sdk-ui/settings'
import { ArrowDown, CheckCircle2, Circle, Loader2, XCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DiffStat } from '../../src/components/acp/AcpDiffView'
import { CopyCodeBtn } from '../../src/components/CodeBlock'
import { useI18n } from '../../src/hooks/useI18n'
import { fileChanges } from '../../src/lib/acp-diff'
import type { AcpTimelineEntry } from '../../src/lib/acp-session-helpers'
import { relativePath, type ToolTimelineEntry } from '../../src/lib/acp-step'
import { withPositionalKeys } from '../../src/lib/positional-keys'
import { SentAttachments } from './acp-attachments'
import { AcpMarkdown } from './acp-markdown'
import { COLUMN } from './acp-styles'
import { runningTool, type TranscriptBlock, type Turn, toTurns } from './acp-transcript'
import { isWorkingStatus } from './acp-view'
import { AcpWorkLog, StepText } from './acp-work-log'

const PINNED_PX = 80

function PlanIcon({ status }: { status: string }) {
  if (status === 'completed') return <CheckCircle2 size={14} className="mm-pop text-ok" aria-hidden="true" />
  if (status === 'in_progress') return <Loader2 size={14} className="animate-spin text-accent" aria-hidden="true" />
  if (status === 'failed' || status === 'blocked')
    return <XCircle size={14} className="mm-pop text-danger" aria-hidden="true" />
  return <Circle size={14} className="text-text-subtle" aria-hidden="true" />
}

function PlanEntry({ entry }: { entry: Extract<AcpTimelineEntry, { type: 'plan' }> }) {
  const { t } = useI18n()
  const done = entry.entries.filter((step) => step.status === 'completed').length
  return (
    <section
      data-testid="acp-plan-entry"
      className="mm-rise rounded-xl border border-border-subtle bg-bg-surface px-4 py-3"
    >
      <p className="flex items-center justify-between text-caption font-medium text-text-main">
        {t('settings.acp.timeline.plan')}
        <span className="tabular-nums text-text-muted">
          {done}/{entry.entries.length}
        </span>
      </p>
      <ol className="mt-2 space-y-1.5">
        {withPositionalKeys(entry.entries, (step) => step.content).map(({ key, item: step }) => (
          <li key={key} className="flex items-start gap-2 text-caption">
            <span className="mt-0.5 shrink-0">
              <PlanIcon status={step.status} />
            </span>
            <span className={step.status === 'completed' ? 'text-text-muted line-through' : 'text-text-main'}>
              {step.content}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Answer({ entry }: { entry: Extract<AcpTimelineEntry, { type: 'message' }> }) {
  const { t } = useI18n()
  return (
    <div data-testid="acp-message-entry" className="mm-rise group">
      <AcpMarkdown text={entry.text} />
      {!entry.streaming && (
        <div className="-ml-1.5 mt-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
          <CopyCodeBtn code={entry.text} idleLabel={t('settings.acp.timeline.copyAnswer')} />
        </div>
      )}
    </div>
  )
}

function EntryBlock({ entry }: { entry: Extract<TranscriptBlock, { type: 'entry' }>['entry'] }) {
  if (entry.type === 'user') {
    return (
      <div data-testid="acp-user-entry" className="mm-rise flex flex-col items-end gap-2">
        <SentAttachments previews={entry.images} files={entry.files} />
        <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-surface-raise-strong px-4 py-2.5 text-sm leading-relaxed text-text-main">
          {entry.text}
        </p>
      </div>
    )
  }
  if (entry.type === 'message') return <Answer entry={entry} />
  if (entry.type === 'plan') return <PlanEntry entry={entry} />
  return (
    <p
      role="alert"
      className="mm-shake rounded-xl border border-danger-rim bg-danger-soft px-4 py-2.5 text-caption text-danger"
    >
      {entry.message}
    </p>
  )
}

function ChangedFiles({ turn, cwd, onOpen }: { turn: Turn; cwd?: string; onOpen: () => void }) {
  const { t } = useI18n()
  const changes = fileChanges(turn.entries)
  if (changes.length === 0) return null
  return (
    <button
      type="button"
      data-testid="acp-changed-files"
      onClick={onOpen}
      className="mm-rise block w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-left transition hover:border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
    >
      <span className="block text-caption font-medium text-text-main">
        {t('settings.acp.changes.files', { count: changes.length })}
      </span>
      {changes.map((change) => (
        <span key={change.path} className="mt-1.5 flex items-center gap-3">
          <span className="min-w-0 flex-1 truncate font-mono text-caption text-text-muted" title={change.path}>
            {relativePath(change.path, cwd)}
          </span>
          <DiffStat added={change.added} removed={change.removed} />
        </span>
      ))}
    </button>
  )
}

function Working({ since, tool, cwd }: { since: number; tool?: ToolTimelineEntry; cwd?: string }) {
  const { t, locale } = useI18n()
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const time = formatLocalDuration(Math.max(0, (now - since) / 1000), locale)
  return (
    <p className="flex items-center gap-2 px-2 text-caption text-text-muted" aria-live="off">
      <Loader2 size={14} className="shrink-0 animate-spin text-accent" aria-hidden="true" />
      <span className="shrink-0 tabular-nums">{t('settings.acp.timeline.working', { time })}</span>
      {tool && <StepText tool={tool} cwd={cwd} />}
    </p>
  )
}

/** Follows new content only while the reader is at the end; scrolling up to read stops it. */
function useStickToEnd(entries: AcpTimelineEntry[], status: string | undefined) {
  const ref = useRef<HTMLDivElement>(null)
  const pinned = useRef(true)
  const [away, setAway] = useState(false)
  const toEnd = () => {
    const node = ref.current
    if (node) node.scrollTop = node.scrollHeight
  }
  // biome-ignore lint/correctness/useExhaustiveDependencies: entries and status are the triggers — a chunk grows the content and a permission card shrinks the view.
  useEffect(() => {
    if (pinned.current) toEnd()
  }, [entries, status])
  const onScroll = () => {
    const node = ref.current
    if (!node) return
    pinned.current = node.scrollHeight - node.scrollTop - node.clientHeight < PINNED_PX
    setAway(!pinned.current)
  }
  return { ref, onScroll, away, toEnd }
}

type TimelineProps = {
  entries: AcpTimelineEntry[]
  status: string | undefined
  cwd?: string
  onOpenChanges: () => void
}

export function AcpTimeline({ entries, status, cwd, onOpenChanges }: TimelineProps) {
  const { t } = useI18n()
  const scroll = useStickToEnd(entries, status)
  const turns = toTurns(entries)
  const working = isWorkingStatus(status)
  const lastTurn = turns[turns.length - 1]
  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroll.ref}
        onScroll={scroll.onScroll}
        data-testid="acp-timeline"
        role="log"
        aria-label={t('settings.acp.tab.label')}
        className="h-full overflow-y-auto overscroll-contain [scrollbar-width:thin]"
      >
        <div className={`${COLUMN} space-y-8 py-6`}>
          {turns.length === 0 && !working && (
            <p className="py-16 text-center text-caption text-text-muted">{t('settings.acp.timeline.empty')}</p>
          )}
          {turns.map((turn) => {
            const live = working && turn === lastTurn
            return (
              <div key={turn.id} className="space-y-4">
                {turn.blocks.map((block, index) =>
                  block.type === 'work' ? (
                    <AcpWorkLog
                      key={block.id}
                      entries={block.entries}
                      cwd={cwd}
                      live={live && index === turn.blocks.length - 1}
                    />
                  ) : (
                    <EntryBlock key={block.id} entry={block.entry} />
                  ),
                )}
                {!live && <ChangedFiles turn={turn} cwd={cwd} onOpen={onOpenChanges} />}
              </div>
            )
          })}
          {status === 'running' && (
            <Working
              since={lastTurn?.entries[0]?.timestamp ?? Date.now()}
              tool={runningTool(lastTurn?.entries ?? [])}
              cwd={cwd}
            />
          )}
        </div>
      </div>
      {scroll.away && (
        <button
          type="button"
          onClick={scroll.toEnd}
          title={t('settings.acp.timeline.jumpToEnd')}
          aria-label={t('settings.acp.timeline.jumpToEnd')}
          className="mm-pop absolute bottom-3 left-1/2 flex size-9 -translate-x-1/2 items-center justify-center rounded-full border border-border-strong bg-popover text-text-main shadow-soft transition hover:bg-surface-raise-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <ArrowDown size={16} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
