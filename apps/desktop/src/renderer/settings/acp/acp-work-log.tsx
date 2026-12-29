import {
  AlertCircle,
  Check,
  ChevronRight,
  ChevronsUp,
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
import { describeStep, type ToolFamily, type ToolTimelineEntry, toolCommand, toolFamily } from '../../src/lib/acp-step'
import { countFamilies, headline, type Stage, toStages, type WorkEntry } from './acp-transcript'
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
/** A long run shows its latest stages; the rest is one click away. */
const RECENT_STAGES = 8
const isFailed = (status: string) => status === 'failed' || status === 'error'

function StepStatus({ status }: { status: string }) {
  const { t } = useI18n()
  const label = toolStatusLabel(status, t)
  if (status === 'completed') return <Check size={13} className="mm-pop shrink-0 text-ok" aria-label={label} />
  if (isFailed(status)) return <AlertCircle size={13} className="mm-pop shrink-0 text-danger" aria-label={label} />
  return <Loader2 size={13} className="shrink-0 animate-spin text-accent" aria-label={label} />
}

/** Verb plus what it acts on: "Ler shipping.ts  src/cart". */
export function StepText({ tool, cwd }: { tool: ToolTimelineEntry; cwd?: string }) {
  const { t } = useI18n()
  const { family, subject, where } = describeStep(tool, cwd)
  return (
    <span className="flex min-w-0 flex-1 items-baseline gap-1.5" title={[subject, where].filter(Boolean).join('  ')}>
      {family !== 'other' && <span className="shrink-0 text-text-subtle">{t(`settings.acp.step.${family}`)}</span>}
      <span className="truncate font-mono text-text-main">{subject}</span>
      {where && <span className="min-w-0 shrink-[9999] truncate text-text-subtle">{where}</span>}
    </span>
  )
}

function ToolDetail({ input, output, changes }: { input: string; output: string; changes: FileChange[] }) {
  const { t } = useI18n()
  return (
    <div className="mm-rise mb-2 ml-7 mt-1 divide-y divide-border-subtle overflow-hidden rounded-xl border border-border-subtle bg-surface-sunken">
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

function ToolStep({ tool, cwd }: { tool: ToolTimelineEntry; cwd?: string }) {
  const Icon = FAMILY_ICON[toolFamily(tool.kind)]
  const changes = fileChanges([tool])
  const command = toolCommand(tool)
  const input = command ? `$ ${command}` : formatArguments(tool.rawInput)
  const output = toolContentText(tool.content)
  const row = (
    <>
      <Icon size={14} className="shrink-0" aria-hidden="true" />
      <StepText tool={tool} cwd={cwd} />
      {changes.length > 0 && <DiffStat {...changeTotals(changes)} />}
      <StepStatus status={tool.status} />
    </>
  )
  if (!input && !output && changes.length === 0) {
    return (
      <div
        data-testid="acp-tool-entry"
        className="mm-rise flex items-center gap-2 px-2 py-1 text-caption text-text-muted"
      >
        {row}
      </div>
    )
  }
  return (
    <details data-testid="acp-tool-entry" className="mm-rise">
      <summary className={ROW}>{row}</summary>
      <ToolDetail input={input} output={output} changes={changes} />
    </details>
  )
}

function FamilyCounts({ tools }: { tools: ToolTimelineEntry[] }) {
  const { t } = useI18n()
  return countFamilies(tools).map(({ family, count }) => {
    const Icon = FAMILY_ICON[family]
    return (
      <span key={family} className="inline-flex items-center gap-1" title={t(`settings.acp.family.${family}`)}>
        <Icon size={13} aria-label={t(`settings.acp.family.${family}`)} />
        <span className="tabular-nums">{count}</span>
      </span>
    )
  })
}

/** Tools of a folded stretch at a glance: how many of each kind, lines changed and failures. */
function ToolsSummary({ tools }: { tools: ToolTimelineEntry[] }) {
  const { t } = useI18n()
  const failures = tools.filter((tool) => isFailed(tool.status)).length
  const changes = fileChanges(tools)
  return (
    <span className="flex shrink-0 items-center gap-3 text-text-subtle">
      <FamilyCounts tools={tools} />
      {changes.length > 0 && <DiffStat {...changeTotals(changes)} />}
      {failures > 0 && (
        <span className="inline-flex items-center gap-1 text-danger">
          <AlertCircle size={13} aria-label={t('settings.acp.toolStatus.failed')} />
          <span className="tabular-nums">{failures}</span>
        </span>
      )}
    </span>
  )
}

function StageBody({ stage, title, cwd }: { stage: Stage; title: string; cwd?: string }) {
  const thought = stage.thought.trim()
  // The heading already says the first sentence.
  const rest = thought.startsWith(title) ? thought.slice(title.length).trim() : thought
  return (
    <div className="mm-rise mb-2 ml-[0.9rem] border-l border-border-subtle pl-2">
      {rest && <p className="whitespace-pre-wrap px-2 py-1 text-caption leading-relaxed text-text-muted">{rest}</p>}
      {stage.tools.map((tool) => (
        <ToolStep key={tool.id} tool={tool} cwd={cwd} />
      ))}
    </div>
  )
}

/** One stage: the thought is its heading and the tools fold under it. */
function StageRow({ stage, live, cwd }: { stage: Stage; live: boolean; cwd?: string }) {
  const [chosen, setChosen] = useState<boolean | null>(null)
  const title = headline(stage.thought)
  if (!title) return stage.tools.map((tool) => <ToolStep key={tool.id} tool={tool} cwd={cwd} />)
  const open = chosen ?? live
  const only = stage.tools[1] ? undefined : stage.tools[0] && describeStep(stage.tools[0], cwd)
  return (
    <div data-testid="acp-stage">
      <button type="button" aria-expanded={open} onClick={() => setChosen(!open)} className={ROW}>
        <Chevron open={open} />
        <span className="min-w-0 flex-1 truncate text-text-main">{title}</span>
        {!open && only && <span className="max-w-[45%] truncate font-mono text-text-subtle">{only.subject}</span>}
        {!open && <ToolsSummary tools={stage.tools} />}
      </button>
      {open && <StageBody stage={stage} title={title} cwd={cwd} />}
    </div>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <ChevronRight size={14} className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true" />
  )
}

function Stages({ stages, live, cwd }: { stages: Stage[]; live: boolean; cwd?: string }) {
  const { t } = useI18n()
  const [all, setAll] = useState(false)
  const hidden = all ? 0 : Math.max(0, stages.length - RECENT_STAGES)
  return (
    <div className="mt-1">
      {hidden > 0 && (
        <button type="button" onClick={() => setAll(true)} className={ROW}>
          <ChevronsUp size={14} className="shrink-0" aria-hidden="true" />
          {t('settings.acp.timeline.earlier', { count: hidden })}
        </button>
      )}
      {stages.slice(hidden).map((stage, index, shown) => (
        <StageRow
          key={stage.id}
          stage={stage}
          live={(live && index === shown.length - 1) || stages.length === 1}
          cwd={cwd}
        />
      ))}
    </div>
  )
}

/** One stretch of agent work: open while it happens, folded to one line once the agent moves on. */
export function AcpWorkLog({ entries, live, cwd }: { entries: WorkEntry[]; live: boolean; cwd?: string }) {
  const { t } = useI18n()
  const [chosen, setChosen] = useState<boolean | null>(null)
  const open = chosen ?? live
  const stages = toStages(entries)
  const tools = stages.flatMap((stage) => stage.tools)
  const label =
    tools.length > 0 ? t('settings.acp.timeline.steps', { count: tools.length }) : t('settings.acp.timeline.thought')
  return (
    <div data-testid="acp-work-log">
      <button type="button" aria-expanded={open} onClick={() => setChosen(!open)} className={ROW}>
        <Chevron open={open} />
        <span className="font-medium">{label}</span>
        <ToolsSummary tools={tools} />
      </button>
      {open && <Stages stages={stages} live={live} cwd={cwd} />}
    </div>
  )
}
