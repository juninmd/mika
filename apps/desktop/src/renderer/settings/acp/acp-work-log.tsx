import {
  AlertCircle,
  Brain,
  Check,
  ChevronRight,
  FileText,
  Loader2,
  type LucideIcon,
  Pencil,
  Search,
  Terminal,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { AcpDiffHunks, DiffStat } from '../../src/components/acp/AcpDiffView'
import { formatArguments } from '../../src/components/acp/acp-permission-view'
import { CopyCodeBtn } from '../../src/components/CodeBlock'
import { useI18n } from '../../src/hooks/useI18n'
import { changeTotals, type FileChange, fileChanges } from '../../src/lib/acp-diff'
import { countFamilies, type ToolFamily, type ToolTimelineEntry, toolFamily, type WorkEntry } from './acp-transcript'
import { toolContentText, toolStatusLabel } from './acp-view'

const FAMILY_ICON: Record<ToolFamily, LucideIcon> = {
  read: FileText,
  edit: Pencil,
  execute: Terminal,
  search: Search,
  other: Wrench,
}
const FOCUS = 'rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'
const ROW = `flex w-full cursor-pointer list-none items-center gap-2 px-2 py-1 text-left text-caption text-text-muted transition hover:bg-surface-raise hover:text-text-main ${FOCUS}`
const isFailed = (status: string) => status === 'failed' || status === 'error'

function StepStatus({ status }: { status: string }) {
  const { t } = useI18n()
  const label = toolStatusLabel(status, t)
  if (status === 'completed') return <Check size={13} className="shrink-0 text-ok" aria-label={label} />
  if (isFailed(status)) return <AlertCircle size={13} className="shrink-0 text-danger" aria-label={label} />
  return <Loader2 size={13} className="shrink-0 animate-spin text-accent" aria-label={label} />
}

function ToolDetail({ input, output, changes }: { input: string; output: string; changes: FileChange[] }) {
  const { t } = useI18n()
  return (
    <div className="mb-2 ml-7 mt-1 divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-surface-sunken">
      {changes.map((change) => (
        <AcpDiffHunks key={change.path} change={change} />
      ))}
      {changes.length === 0 && input && (
        <section aria-label={t('settings.acp.timeline.toolInput')} className="max-h-40 overflow-auto px-3 py-2">
          <pre className="whitespace-pre-wrap font-mono text-caption text-text-main">{input}</pre>
        </section>
      )}
      {output && (
        <section aria-label={t('settings.acp.timeline.toolOutput')} className="relative">
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap py-2 pl-3 pr-10 font-mono text-caption text-text-muted">
            {output}
          </pre>
          <div className="absolute right-3 top-1.5 rounded-md bg-surface-sunken">
            <CopyCodeBtn code={output} />
          </div>
        </section>
      )}
    </div>
  )
}

function ToolStep({ entry }: { entry: ToolTimelineEntry }) {
  const Icon = FAMILY_ICON[toolFamily(entry.kind)]
  const changes = fileChanges([entry])
  const input = formatArguments(entry.rawInput)
  const output = toolContentText(entry.content)
  const row = (
    <>
      <Icon size={14} className="shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate" title={entry.title}>
        {entry.title.replace(/`/g, '')}
      </span>
      {changes.length > 0 && <DiffStat {...changeTotals(changes)} />}
      <StepStatus status={entry.status} />
    </>
  )
  if (!input && !output && changes.length === 0) {
    return (
      <div data-testid="acp-tool-entry" className="flex items-center gap-2 px-2 py-1 text-caption text-text-muted">
        {row}
      </div>
    )
  }
  return (
    <details data-testid="acp-tool-entry">
      <summary className={ROW}>{row}</summary>
      <ToolDetail input={input} output={output} changes={changes} />
    </details>
  )
}

function ThoughtStep({ text }: { text: string }) {
  const { t } = useI18n()
  return (
    <details data-testid="acp-thought-entry">
      <summary className={ROW}>
        <Brain size={14} className="shrink-0" aria-hidden="true" />
        <span className="shrink-0">{t('settings.acp.timeline.thought')}</span>
        <span className="min-w-0 flex-1 truncate text-text-subtle" aria-hidden="true">
          {text.replace(/\s+/g, ' ').slice(0, 160)}
        </span>
      </summary>
      <p className="mb-2 ml-7 mt-1 whitespace-pre-wrap border-l-2 border-border-subtle pl-3 text-caption leading-relaxed text-text-muted">
        {text}
      </p>
    </details>
  )
}

function WorkSummary({ entries }: { entries: WorkEntry[] }) {
  const { t } = useI18n()
  const failures = entries.filter((entry) => entry.type === 'tool' && isFailed(entry.status)).length
  return (
    <>
      <span>{t('settings.acp.timeline.steps', { count: entries.length })}</span>
      {countFamilies(entries).map(({ family, count }) => {
        const Icon = FAMILY_ICON[family]
        return (
          <span key={family} className="inline-flex items-center gap-1" title={t(`settings.acp.family.${family}`)}>
            <Icon size={13} aria-label={t(`settings.acp.family.${family}`)} />
            <span className="tabular-nums">{count}</span>
          </span>
        )
      })}
      {failures > 0 && (
        <span className="inline-flex items-center gap-1 text-danger">
          <AlertCircle size={13} aria-label={t('settings.acp.toolStatus.failed')} />
          <span className="tabular-nums">{failures}</span>
        </span>
      )}
    </>
  )
}

/** One stretch of agent work: open while it happens, folded to one line once the agent moves on. */
export function AcpWorkLog({ entries, live }: { entries: WorkEntry[]; live: boolean }) {
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? live
  return (
    <div data-testid="acp-work-log">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setChosen(!open)}
        className={`flex items-center gap-3 px-2 py-1 text-caption text-text-muted transition hover:bg-surface-raise hover:text-text-main ${FOCUS}`}
      >
        <ChevronRight size={14} className={`transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
        <WorkSummary entries={entries} />
      </button>
      {open && (
        <div className="ml-4 mt-1 border-l border-border-subtle pl-2">
          {entries.map((entry) =>
            entry.type === 'tool' ? (
              <ToolStep key={entry.id} entry={entry} />
            ) : (
              <ThoughtStep key={entry.id} text={entry.text} />
            ),
          )}
        </div>
      )}
    </div>
  )
}
