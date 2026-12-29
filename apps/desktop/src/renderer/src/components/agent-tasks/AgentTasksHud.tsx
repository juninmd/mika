import { ExternalLink, Laptop, Minus } from 'lucide-react'
import { type KeyboardEvent, memo, useEffect, useRef } from 'react'
import { useAgentTaskRequests } from '../../hooks/useAgentTaskRequests'
import { useAgentTasks } from '../../hooks/useAgentTasks'
import { useI18n } from '../../hooks/useI18n'
import type { AgentTask } from '../../lib/agent-tasks'
import { layerStyle } from '../../lib/layer-styles'
import { openSettingsTab } from '../../lib/settings-navigation'
import { useAgentTasksStore } from '../../store/useAgentTasksStore'
import type { HudLayout } from '../hud/hud-layout'
import { AgentTaskCard } from './AgentTaskCard'
import { AgentTaskComposer } from './AgentTaskComposer'
import { AgentTaskStateIcon } from './AgentTaskStateIcon'
import { clockText, projectNames, stateText } from './agent-task-view'

const HEADER_BUTTON =
  'inline-flex size-7 cursor-pointer items-center justify-center rounded-lg text-text-muted transition hover:bg-surface-raise hover:text-text-main focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus'

const setOpen = (open: boolean) => useAgentTasksStore.getState().setOpen(open)

type ViewProps = { tasks: AgentTask[]; now: number }

/** One line: which projects, and what is happening in the one that matters most. */
function Chip({ tasks, now }: ViewProps) {
  const { t } = useI18n()
  const [first] = tasks
  if (!first) return null
  const projects = projectNames(tasks)
  return (
    <button
      type="button"
      data-testid="agent-tasks-chip"
      data-state={first.state}
      aria-expanded={false}
      aria-label={`${t('shell.agentTasks.open', { projects })}. ${stateText(first, t)}`}
      onClick={() => setOpen(true)}
      className={`hud-glass-strong animate-in fade-in zoom-in-95 pointer-events-auto flex h-full max-w-full cursor-pointer items-center gap-2 rounded-full px-3 text-caption transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus ${first.state === 'waiting' ? 'ring-1 ring-warn' : ''}`}
    >
      <AgentTaskStateIcon state={first.state} />
      <span className="max-w-[50%] shrink-0 truncate font-bold text-text-main">{projects}</span>
      <span className="min-w-0 truncate text-text-muted">{stateText(first, t)}</span>
      <span className="shrink-0 tabular-nums text-text-muted">{clockText(first, now)}</span>
    </button>
  )
}

function Panel({ tasks, now }: ViewProps) {
  const { t } = useI18n()
  const selectedId = useAgentTasksStore((state) => state.selectedId)
  const selected = tasks.find(({ id }) => id === selectedId) ?? tasks[0]
  // The list reorders when an agent stops or ends; what the owner is writing to must not change with it.
  const pinned = selected?.id
  useEffect(() => {
    if (pinned) useAgentTasksStore.getState().select(pinned)
  }, [pinned])
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape') return
    // The window's own Escape also turns the mic off.
    event.stopPropagation()
    setOpen(false)
  }

  return (
    <section
      data-testid="agent-tasks-panel"
      aria-label={t('shell.agentTasks.title')}
      onKeyDown={onKeyDown}
      className="hud-glass-strong animate-in fade-in zoom-in-95 pointer-events-auto flex max-h-full w-full flex-col rounded-2xl p-2.5 shadow-2xl"
    >
      <header className="mb-1 flex items-center gap-2">
        <Laptop size={15} aria-hidden="true" className="text-accent" />
        <h2 className="flex-1 truncate text-sm font-bold text-text-main">{t('shell.agentTasks.title')}</h2>
        <button
          type="button"
          className={HEADER_BUTTON}
          title={t('shell.agentTasks.openAll')}
          aria-label={t('shell.agentTasks.openAll')}
          onClick={() => openSettingsTab('acp')}
        >
          <ExternalLink size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={HEADER_BUTTON}
          title={t('shell.agentTasks.minimize')}
          aria-label={t('shell.agentTasks.minimize')}
          onClick={() => setOpen(false)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
      </header>
      <ul className="mm-stagger mb-2 min-h-0 flex-1 space-y-1 overflow-y-auto">
        {tasks.map((task) => (
          <AgentTaskCard
            key={task.id}
            task={task}
            now={now}
            selected={task === selected}
            onSelect={() => useAgentTasksStore.getState().select(task.id)}
          />
        ))}
      </ul>
      {selected && <AgentTaskComposer task={selected} />}
    </section>
  )
}

type Props = {
  layout: HudLayout
  /** The chat field is open where this sits: the chip moves up and the panel gives way. */
  chatOpen: boolean
}

/** Next to her while coding agents work: in which projects, how it is going, what else to ask, and stop. */
export const AgentTasksHud = memo(function AgentTasksHud({ layout, chatOpen }: Props) {
  const { t } = useI18n()
  const { tasks, now } = useAgentTasks()
  useAgentTaskRequests(t('shell.agentTasks.noFollowUp'))
  const open = useAgentTasksStore((state) => state.open)
  const wasOpen = useRef(open)
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (chatOpen) setOpen(false)
  }, [chatOpen])
  useEffect(() => {
    if (wasOpen.current && !open && !chatOpen) boxRef.current?.querySelector('button')?.focus()
    wasOpen.current = open
  }, [open, chatOpen])

  if (tasks.length === 0) return null
  const { x, y, width, height } = layout.agentTasks
  const top = layout.face.y + layout.face.height + layout.gap
  const box = open
    ? { top, bottom: layout.dockZone, width }
    : { top: chatOpen ? y - layout.composerZone : y, height, width }
  return (
    <div
      ref={boxRef}
      className="electron-no-drag pointer-events-none absolute flex items-end"
      style={layerStyle(open ? 'panels' : 'hud', { left: x, ...box })}
    >
      {open ? <Panel tasks={tasks} now={now} /> : <Chip tasks={tasks} now={now} />}
    </div>
  )
})
