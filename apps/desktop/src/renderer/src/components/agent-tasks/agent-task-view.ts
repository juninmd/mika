import type { TranslationDict } from '@mika/sdk/i18n'
import type { Translate } from '../../hooks/useI18n'
import { describeStep } from '../../lib/acp-step'
import type { AgentTask, AgentTaskState } from '../../lib/agent-tasks'

const STATE_KEYS: Record<Exclude<AgentTaskState, 'working'>, keyof TranslationDict> = {
  waiting: 'shell.agentTasks.waiting',
  stopping: 'shell.agentTasks.stopping',
  done: 'shell.agentTasks.done',
  failed: 'shell.agentTasks.failed',
  stopped: 'shell.agentTasks.stopped',
}

export const STATE_TONE: Record<AgentTaskState, string> = {
  waiting: 'text-warn',
  stopping: 'text-text-muted',
  working: 'text-accent',
  done: 'text-ok',
  failed: 'text-danger',
  stopped: 'text-text-muted',
}

export const isRunning = ({ run }: AgentTask) => run.endedAt === undefined

/** What the agent is doing right now, in a few words. */
export function stepText({ step, session }: AgentTask, t: Translate): string {
  if (step?.type === 'tool') {
    const { family, subject } = describeStep(step, session.cwd)
    return family === 'other' ? subject : `${t(`settings.acp.step.${family}`)} ${subject}`
  }
  if (step?.type === 'message') return t('shell.agentTasks.writing')
  return t(step ? 'shell.agentTasks.thinking' : 'shell.agentTasks.starting')
}

export function stateText(task: AgentTask, t: Translate): string {
  return task.state === 'working' ? stepText(task, t) : t(STATE_KEYS[task.state])
}

/** What the agent said at the end, or why it failed. */
export function resultText({ step }: AgentTask): string {
  if (step?.type === 'message') return step.text.trim()
  return step?.type === 'error' ? step.message : ''
}

/** `m:ss`, `h:mm:ss` past the hour. */
export function clockText({ run }: AgentTask, now: number): string {
  const seconds = Math.max(0, Math.floor(((run.endedAt ?? now) - run.startedAt) / 1000))
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
  const tail = `${h > 0 ? String(m).padStart(2, '0') : m}:${String(s).padStart(2, '0')}`
  return h > 0 ? `${h}:${tail}` : tail
}

/** Projects with work in them, each once. */
export function projectNames(tasks: readonly AgentTask[]): string {
  return [...new Set(tasks.map(({ project, session }) => project || session.agentName || session.agentId))].join(', ')
}
