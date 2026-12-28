import { AlertTriangle, Check, LoaderCircle, type LucideIcon, ShieldQuestion, Square } from 'lucide-react'
import type { AgentTaskState } from '../../lib/agent-tasks'
import { STATE_TONE } from './agent-task-view'

const ICONS: Record<AgentTaskState, LucideIcon> = {
  waiting: ShieldQuestion,
  stopping: LoaderCircle,
  working: LoaderCircle,
  done: Check,
  failed: AlertTriangle,
  stopped: Square,
}

/** Decorative: the state is always written next to it. */
export function AgentTaskStateIcon({ state }: { state: AgentTaskState }) {
  const Icon = ICONS[state]
  const spin = state === 'working' || state === 'stopping' ? 'motion-safe:animate-spin' : 'mm-pop'
  return <Icon key={state} size={13} aria-hidden="true" className={`shrink-0 ${STATE_TONE[state]} ${spin}`} />
}
