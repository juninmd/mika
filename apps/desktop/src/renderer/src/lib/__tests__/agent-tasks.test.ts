import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import type { AcpTimelineEntry } from '../acp-session-helpers'
import { agentTasks, dropExpiredRuns, KEEP_FINISHED_MS, requestRoute, stepSubject, trackRuns } from '../agent-tasks'

const session = (patch: Partial<AcpSessionMetadata>): AcpSessionMetadata => ({
  id: 'acp-1',
  acpSessionId: 's',
  agentId: 'opencode',
  agentName: 'OpenCode',
  cwd: '/home/ana/loja',
  status: 'running',
  ...patch,
})
const tool = (patch: Partial<Extract<AcpTimelineEntry, { type: 'tool' }>>): AcpTimelineEntry => ({
  id: 't',
  type: 'tool',
  toolCallId: 't',
  title: 'read',
  status: 'in_progress',
  timestamp: 1,
  ...patch,
})

describe('trackRuns', () => {
  it('times one run per request, and starts over when the same conversation gets another one', () => {
    const first = trackRuns({}, [session({ status: 'starting' })], 1000)
    const waiting = trackRuns(first, [session({ status: 'awaiting_permission' })], 2000)
    expect(waiting, 'waiting for the owner is still the same run').toBe(first)
    const done = trackRuns(waiting, [session({ status: 'ready' })], 5000)
    expect(done['acp-1']).toEqual({ startedAt: 1000, endedAt: 5000, outcome: 'done' })
    expect(trackRuns(done, [session({ status: 'running' })], 9000)['acp-1']).toEqual({ startedAt: 9000 })
  })

  it('keeps how the run ended after the agent of a delegated task leaves', () => {
    const running = trackRuns({}, [session({ background: true })], 0)
    const failed = trackRuns(running, [session({ background: true, status: 'error' })], 10)
    const left = trackRuns(failed, [session({ background: false, status: 'disconnected' })], 20)
    expect(left['acp-1']?.outcome).toBe('failed')
    const stopping = trackRuns(running, [session({ status: 'cancelling' })], 10)
    expect(trackRuns(stopping, [session({ status: 'error' })], 20)['acp-1']?.outcome).toBe('stopped')
  })

  it('ignores conversations that were never seen working', () => {
    expect(trackRuns({}, [session({ status: 'disconnected' })], 0)).toEqual({})
  })
})

describe('agentTasks', () => {
  it('puts who needs the owner first, then who works, then what just ended', () => {
    const sessions = [
      session({ id: 'done', status: 'ready' }),
      session({ id: 'working', status: 'running', cwd: 'D:\\Solutions\\mika\\' }),
      session({ id: 'waiting', status: 'awaiting_permission' }),
      session({ id: 'old', status: 'disconnected' }),
    ]
    const runs = {
      done: { startedAt: 0, endedAt: 100, outcome: 'done' as const },
      working: { startedAt: 50 },
      waiting: { startedAt: 60 },
    }
    const tasks = agentTasks(sessions, {}, runs)
    expect(tasks.map(({ id, state }) => [id, state])).toEqual([
      ['waiting', 'waiting'],
      ['working', 'working'],
      ['done', 'done'],
    ])
    expect(tasks[1]?.project).toBe('mika')
  })

  it('lets go of a finished task after a while, never of one still running', () => {
    const runs = { done: { startedAt: 0, endedAt: 100, outcome: 'done' as const }, working: { startedAt: 0 } }
    expect(dropExpiredRuns(runs, 99 + KEEP_FINISHED_MS)).toBe(runs)
    expect(dropExpiredRuns(runs, 100 + KEEP_FINISHED_MS)).toEqual({ working: { startedAt: 0 } })
  })

  it('tells the plan and the latest step of the agent', () => {
    const plan: AcpTimelineEntry = {
      id: 'p',
      type: 'plan',
      timestamp: 1,
      entries: [
        { content: 'a', status: 'completed' },
        { content: 'b', status: 'pending' },
      ],
    }
    const timelines = { 'acp-1': [plan, tool({ title: 'edit', kind: 'edit', locations: [{ path: '/x/frete.ts' }] })] }
    const [task] = agentTasks([session({})], timelines, { 'acp-1': { startedAt: 0 } })
    expect(task?.plan).toEqual({ done: 1, total: 2 })
    expect(task?.step).toMatchObject({ type: 'tool', title: 'edit' })
  })
})

describe('stepSubject', () => {
  it('says which file or term a bare tool name is about, and nothing when the title already does', () => {
    expect(stepSubject(tool({ locations: [{ path: 'C:\\mika\\src\\vrm-beat.ts' }] }))).toBe('vrm-beat.ts')
    expect(stepSubject(tool({ title: 'grep', rawInput: { pattern: 'headDown' } }))).toBe('headDown')
    expect(stepSubject(tool({ title: 'read', rawInput: { filePath: '/a/b.ts' } }))).toBe('b.ts')
    expect(stepSubject(tool({ title: 'Read src/b.ts', locations: [{ path: '/a/src/b.ts' }] }))).toBe('')
    expect(stepSubject(tool({ title: 'read', rawInput: 'x' }))).toBe('')
  })
})

describe('requestRoute', () => {
  it('waits for a busy agent, and for the one of a delegated task to leave before continuing it', () => {
    expect(requestRoute(session({ status: 'running' }))).toBe('wait')
    expect(requestRoute(session({ id: 'delegate-1', background: true, status: 'ready' }))).toBe('wait')
    expect(
      requestRoute(session({ id: 'delegate-1', background: false, status: 'disconnected', resumable: true })),
    ).toBe('continue')
  })

  it('talks straight to an agent that is still open', () => {
    expect(requestRoute(session({ status: 'ready' }))).toBe('prompt')
    expect(requestRoute(session({ status: 'error' }))).toBe('prompt')
  })

  it('has nowhere to send when the agent left and cannot pick the conversation up', () => {
    expect(requestRoute(session({ status: 'disconnected', resumable: false }))).toBe('none')
    expect(requestRoute(session({ id: 'delegate-1', acpSessionId: '', background: true, status: 'error' }))).toBe(
      'none',
    )
  })
})
