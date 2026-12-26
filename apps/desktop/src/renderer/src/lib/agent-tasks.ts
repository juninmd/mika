import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { basename, isWorkingStatus } from '../../settings/acp/acp-view'
import {
  type AcpTimelineEntry,
  canPrompt,
  isDelegatedSession,
  neverOpened,
  normalizeAcpStatus,
  sessionTitle,
} from './acp-session-helpers'

/** A finished task stays on screen this long, so the owner sees how it ended and can ask for more. */
export const KEEP_FINISHED_MS = 5 * 60_000

type Outcome = 'done' | 'failed' | 'stopped'
/** One request to an agent, from the moment this window saw it start. */
type AgentRun = { startedAt: number; endedAt?: number; outcome?: Outcome; stopping?: true }
export type AgentRuns = Readonly<Record<string, AgentRun>>
type Timelines = Readonly<Record<string, AcpTimelineEntry[]>>

export type AgentTaskState = 'waiting' | 'stopping' | 'working' | Outcome
export type AgentTask = {
  id: string
  session: AcpSessionMetadata
  /** Folder name of the project the agent works in. */
  project: string
  title: string
  state: AgentTaskState
  run: AgentRun
  step: AcpTimelineEntry | null
  plan: { done: number; total: number } | null
}

const OUTCOMES: Record<string, Outcome> = { ready: 'done', idle: 'done', error: 'failed' }
const isWorking = (session: AcpSessionMetadata) => isWorkingStatus(session.status)

function nextRun(run: AgentRun | undefined, session: AcpSessionMetadata, now: number): AgentRun | undefined {
  const open = run?.endedAt === undefined ? run : undefined
  if (isWorking(session)) {
    const current = open ?? { startedAt: now }
    return session.status === 'cancelling' && !current.stopping ? { ...current, stopping: true } : current
  }
  if (!open) return run
  // An agent killed for not stopping by itself reports an error, but the owner asked for it.
  const outcome = open.stopping ? 'stopped' : (OUTCOMES[normalizeAcpStatus(session.status)] ?? 'stopped')
  return { ...open, endedAt: now, outcome }
}

/** Follows when each agent starts and ends; the same object comes back when nothing changed. */
export function trackRuns(runs: AgentRuns, sessions: readonly AcpSessionMetadata[], now: number): AgentRuns {
  const changed: Record<string, AgentRun> = {}
  for (const session of sessions) {
    const run = nextRun(runs[session.id], session, now)
    if (run && run !== runs[session.id]) changed[session.id] = run
  }
  return Object.keys(changed).length > 0 ? { ...runs, ...changed } : runs
}

/** Lets go of what ended a while ago. */
export function dropExpiredRuns(runs: AgentRuns, now: number): AgentRuns {
  const kept = Object.entries(runs).filter(
    ([, { endedAt }]) => endedAt === undefined || now - endedAt < KEEP_FINISHED_MS,
  )
  return kept.length === Object.keys(runs).length ? runs : Object.fromEntries(kept)
}

function stateOf(session: AcpSessionMetadata, run: AgentRun): AgentTaskState {
  if (run.outcome) return run.outcome
  if (session.status === 'awaiting_permission') return 'waiting'
  return session.status === 'cancelling' ? 'stopping' : 'working'
}

function planOf(timeline: readonly AcpTimelineEntry[]): AgentTask['plan'] {
  const plan = timeline.findLast((entry) => entry.type === 'plan')
  if (plan?.type !== 'plan' || plan.entries.length === 0) return null
  return { done: plan.entries.filter(({ status }) => status === 'completed').length, total: plan.entries.length }
}

const RANK: Record<AgentTaskState, number> = { waiting: 0, stopping: 1, working: 1, done: 2, failed: 2, stopped: 2 }

/** What the coding agents are doing now or just finished, whoever needs the owner first. */
export function agentTasks(
  sessions: readonly AcpSessionMetadata[],
  timelines: Timelines,
  runs: AgentRuns,
): AgentTask[] {
  const tasks = sessions.flatMap((session): AgentTask[] => {
    const run = runs[session.id]
    if (!run) return []
    const timeline = timelines[session.id] ?? []
    return [
      {
        id: session.id,
        session,
        run,
        project: basename(session.cwd ?? ''),
        title: sessionTitle(session, timeline),
        state: stateOf(session, run),
        step: timeline.findLast((entry) => entry.type !== 'plan' && entry.type !== 'user') ?? null,
        plan: planOf(timeline),
      },
    ]
  })
  return tasks.sort((a, b) => RANK[a.state] - RANK[b.state] || b.run.startedAt - a.run.startedAt)
}

const PATH_FIELDS = ['filePath', 'file_path', 'path']
const TERM_FIELDS = ['pattern', 'query', 'command', 'url']

function field(source: unknown, keys: readonly string[]): string {
  if (typeof source !== 'object' || source === null) return ''
  const record = source as Record<string, unknown>
  const key = keys.find((name) => typeof record[name] === 'string')
  return key ? String(record[key]) : ''
}

/** File or term of a tool whose title is only its name ("read", "grep"); empty when the title already tells. */
export function stepSubject(entry: AcpTimelineEntry): string {
  if (entry.type !== 'tool' || /[\s/\\]/.test(entry.title.trim())) return ''
  const [location] = Array.isArray(entry.locations) ? entry.locations : []
  const path = field(location, PATH_FIELDS) || field(entry.rawInput, PATH_FIELDS)
  return path ? basename(path) : field(entry.rawInput, TERM_FIELDS)
}

/** How a new request reaches this agent: `wait` for its turn to end, or `none` when nobody would read it. */
export function requestRoute(session: AcpSessionMetadata): 'prompt' | 'continue' | 'wait' | 'none' {
  if (isWorking(session)) return 'wait'
  if (session.background) return neverOpened(session) ? 'none' : 'wait'
  if (canPrompt(session.status) || (session.status === 'error' && !isDelegatedSession(session))) return 'prompt'
  return session.resumable ? 'continue' : 'none'
}
