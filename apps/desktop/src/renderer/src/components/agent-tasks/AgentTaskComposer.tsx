import { ACP_MAX_TASK_CHARS } from '@mika/sdk/contracts'
import { ArrowUp, Clock, FastForward, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useRef } from 'react'
import { interruptAgent, sendToAgent } from '../../hooks/useAgentTaskRequests'
import { useAutoResizeTextarea } from '../../hooks/useAutoResizeTextarea'
import { useI18n } from '../../hooks/useI18n'
import { type AgentTask, requestRoute } from '../../lib/agent-tasks'
import { withPositionalKeys } from '../../lib/positional-keys'
import { type AcpRequest, useAcpQueueStore } from '../../store/useAcpQueueStore'
import { useAgentTasksStore } from '../../store/useAgentTasksStore'
import { projectNames } from './agent-task-view'

const EMPTY: AcpRequest[] = []
const MAX_HEIGHT = 96
const SMALL =
  'inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

/** Requests written while the agent was busy; the first one can cut in. */
function Queue({ task, queue }: { task: AgentTask; queue: AcpRequest[] }) {
  const { t } = useI18n()
  if (queue.length === 0) return null
  return (
    <ul aria-label={t('settings.acp.composer.queue')} className="mb-2 max-h-24 space-y-1 overflow-y-auto">
      {withPositionalKeys(queue, ({ text }) => text).map(({ key, item }, index) => (
        <li key={key} className="flex items-center gap-1.5 rounded-lg bg-bg-surface pl-2 text-caption text-text-muted">
          <Clock size={12} aria-hidden="true" className="shrink-0" />
          <span className="min-w-0 flex-1 truncate">{item.text}</span>
          {index === 0 && task.state === 'working' && (
            <button
              type="button"
              className={SMALL}
              title={t('shell.agentTasks.sendNow')}
              aria-label={t('shell.agentTasks.sendNow')}
              onClick={() => void interruptAgent(task.id)}
            >
              <FastForward size={13} aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            className={SMALL}
            title={t('settings.acp.composer.queueRemove')}
            aria-label={t('settings.acp.composer.queueRemove')}
            onClick={() => useAcpQueueStore.getState().take(task.id, index)}
          >
            <X size={13} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  )
}

export function AgentTaskComposer({ task }: { task: AgentTask }) {
  const { t } = useI18n()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const draft = useAgentTasksStore((state) => state.drafts[task.id] ?? '')
  const error = useAgentTasksStore((state) => state.errors[task.id])
  const queue = useAcpQueueStore((state) => state.queues[task.id] ?? EMPTY)
  useAutoResizeTextarea(fieldRef, MAX_HEIGHT, draft)
  const route = requestRoute(task.session)

  // biome-ignore lint/correctness/useExhaustiveDependencies: picking another task moves the focus to its field.
  useEffect(() => fieldRef.current?.focus(), [task.id])

  if (route === 'none') return <p className="text-caption text-text-muted">{t('shell.agentTasks.noFollowUp')}</p>

  const send = () => {
    if (draft.trim()) sendToAgent(task.session, draft.trim())
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    send()
  }
  const label = t('shell.agentTasks.request', { project: projectNames([task]) })
  const sendLabel = t(route === 'wait' ? 'settings.acp.composer.queueAdd' : 'settings.acp.composer.send')

  return (
    <div>
      <Queue task={task} queue={queue} />
      {error && (
        <p role="alert" className="mb-2 text-caption text-danger [overflow-wrap:anywhere]">
          {t('shell.agentTasks.refused', { reason: error })}
        </p>
      )}
      <div className="flex items-end gap-1.5 rounded-xl border border-border-subtle bg-bg-surface p-1.5 focus-within:border-accent-rim">
        <textarea
          ref={fieldRef}
          rows={1}
          value={draft}
          maxLength={ACP_MAX_TASK_CHARS}
          aria-label={label}
          placeholder={label}
          onChange={(event) => useAgentTasksStore.getState().setDraft(task.id, event.target.value)}
          onKeyDown={onKeyDown}
          className="min-w-0 flex-1 resize-none bg-transparent px-1.5 py-1 text-sm text-text-main outline-none placeholder:text-text-muted"
        />
        <button
          type="button"
          disabled={!draft.trim()}
          title={sendLabel}
          aria-label={sendLabel}
          onClick={send}
          className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full bg-text-main text-bg-deep transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default disabled:opacity-40"
        >
          <ArrowUp size={15} aria-hidden="true" />
        </button>
      </div>
      {route === 'wait' && <p className="mt-1.5 text-micro text-text-muted">{t('shell.agentTasks.queueHint')}</p>}
    </div>
  )
}
