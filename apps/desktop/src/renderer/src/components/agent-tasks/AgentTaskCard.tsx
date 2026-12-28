import { Square, X } from 'lucide-react'
import { stopAgent } from '../../hooks/useAgentTaskRequests'
import { useI18n } from '../../hooks/useI18n'
import type { AgentTask } from '../../lib/agent-tasks'
import { useAgentTasksStore } from '../../store/useAgentTasksStore'
import { HarnessIcon } from '../acp/HarnessIcon'
import { AgentTaskStateIcon } from './AgentTaskStateIcon'
import { clockText, isRunning, projectNames, resultText, stateText } from './agent-task-view'

const ACTION =
  'inline-flex h-7 shrink-0 cursor-pointer items-center justify-center rounded-lg transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default disabled:opacity-50'

/** What was asked and how far it got: the part that only the picked task spends height on. */
function Details({ task }: { task: AgentTask }) {
  const { t } = useI18n()
  const { session, plan } = task
  const running = isRunning(task)
  const result = running ? '' : resultText(task)
  return (
    <div className="mm-rise px-1 pb-0.5 text-micro text-text-muted">
      <p className="flex items-center gap-1.5">
        <span title={session.agentName} className="shrink-0">
          <HarnessIcon id={session.agentId} name={session.agentName} size={11} />
        </span>
        <span className="min-w-0 flex-1 truncate" title={task.request}>
          {task.request}
        </span>
        {plan && running && <span className="shrink-0 tabular-nums">{t('shell.agentTasks.plan', plan)}</span>}
      </p>
      {result && (
        <p className="mt-1 line-clamp-3 whitespace-pre-line text-caption text-text-main [overflow-wrap:anywhere]">
          {result}
        </p>
      )}
      {plan && running && (
        <span aria-hidden="true" className="mt-1 block h-0.5 overflow-hidden rounded-full bg-border-subtle">
          <span
            className="block h-full origin-left rounded-full bg-accent transition-transform duration-300"
            style={{ transform: `scaleX(${plan.done / plan.total})` }}
          />
        </span>
      )}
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

/** One row per project, so that two or three fit in the smallest window. */
export function AgentTaskCard({ task, now, selected, onSelect }: Props) {
  const { t } = useI18n()
  return (
    <li
      className={`rounded-xl border p-1 transition-colors ${selected ? 'border-accent-rim bg-accent-soft' : 'border-border-subtle bg-bg-surface'}`}
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          aria-pressed={selected}
          onClick={onSelect}
          className="flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-lg px-1 text-left text-caption focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          <AgentTaskStateIcon state={task.state} />
          <span className="max-w-[55%] shrink-0 truncate font-bold text-text-main" title={task.session.cwd}>
            {projectNames([task])}
          </span>
          <span key={task.state} className="mm-tick min-w-0 flex-1 truncate text-text-muted">
            {stateText(task, t)}
          </span>
          <span className="shrink-0 tabular-nums text-text-muted">{clockText(task, now)}</span>
        </button>
        <CardAction task={task} />
      </div>
      {selected && <Details task={task} />}
    </li>
  )
}
