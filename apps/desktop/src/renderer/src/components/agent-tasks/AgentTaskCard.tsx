import { Folder, Square, X } from 'lucide-react'
import { stopAgent } from '../../hooks/useAgentTaskRequests'
import { useI18n } from '../../hooks/useI18n'
import type { AgentTask } from '../../lib/agent-tasks'
import { useAgentTasksStore } from '../../store/useAgentTasksStore'
import { HarnessIcon } from '../acp/HarnessIcon'
import { AgentTaskStateIcon } from './AgentTaskStateIcon'
import { clockText, isRunning, projectNames, resultText, stateText } from './agent-task-view'

const ACTION =
  'inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default disabled:opacity-50'

function PlanBar({ plan }: { plan: NonNullable<AgentTask['plan']> }) {
  const { t } = useI18n()
  return (
    <div className="mt-1.5 flex items-center gap-2 text-micro text-text-muted">
      <span aria-hidden="true" className="h-1 flex-1 overflow-hidden rounded-full bg-border-subtle">
        <span
          className="block h-full origin-left rounded-full bg-accent transition-transform duration-300"
          style={{ transform: `scaleX(${plan.done / plan.total})` }}
        />
      </span>
      <span className="tabular-nums">{t('shell.agentTasks.plan', plan)}</span>
    </div>
  )
}

function CardAction({ task }: { task: AgentTask }) {
  const { t } = useI18n()
  const project = projectNames([task])
  if (!isRunning(task)) {
    const label = t('shell.agentTasks.dismiss', { project })
    return (
      <button
        type="button"
        title={label}
        aria-label={label}
        className={`${ACTION} w-7 text-text-muted hover:bg-surface-raise hover:text-text-main`}
        onClick={() => useAgentTasksStore.getState().dismiss(task.id)}
      >
        <X size={14} aria-hidden="true" />
      </button>
    )
  }
  return (
    <button
      type="button"
      aria-label={t('shell.agentTasks.stopIn', { project })}
      disabled={task.state === 'stopping'}
      className={`${ACTION} gap-1.5 border border-danger-rim bg-danger-soft px-2 text-caption font-semibold text-danger hover:brightness-110`}
      onClick={() => void stopAgent(task.id)}
    >
      <Square size={10} fill="currentColor" aria-hidden="true" />
      {t('shell.agentTasks.stop')}
    </button>
  )
}

type Props = { task: AgentTask; now: number; selected: boolean; onSelect: () => void }

export function AgentTaskCard({ task, now, selected, onSelect }: Props) {
  const { t } = useI18n()
  const { session, plan } = task
  const result = isRunning(task) ? '' : resultText(task)
  return (
    <li
      className={`rounded-xl border p-2.5 ${selected ? 'border-accent-rim bg-accent-soft' : 'border-border-subtle bg-bg-surface'}`}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="min-w-0 flex-1 cursor-pointer rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <span className="flex items-center gap-1.5 text-sm font-bold text-text-main">
            <Folder size={13} aria-hidden="true" className="shrink-0 text-text-muted" />
            <span className="truncate" title={session.cwd}>
              {projectNames([task])}
            </span>
          </span>
          <span className="mt-0.5 flex items-center gap-1.5 text-caption text-text-muted">
            <HarnessIcon id={session.agentId} name={session.agentName} size={12} />
            <span className="truncate">{session.agentName}</span>
            <span className="ml-auto shrink-0 tabular-nums">{clockText(task, now)}</span>
          </span>
        </button>
        <CardAction task={task} />
      </div>
      <p className="mt-1.5 truncate text-caption text-text-main" title={task.title}>
        {task.title}
      </p>
      <p className="mt-1 flex items-center gap-1.5 text-caption text-text-muted">
        <AgentTaskStateIcon state={task.state} />
        <span className="truncate">{stateText(task, t)}</span>
      </p>
      {result && (
        <p className="mt-1.5 line-clamp-3 whitespace-pre-line text-caption text-text-main [overflow-wrap:anywhere]">
          {result}
        </p>
      )}
      {plan && isRunning(task) && <PlanBar plan={plan} />}
    </li>
  )
}
