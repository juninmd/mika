import type { AcpSessionUpdatePayload } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { changeTotals, collapseUnchanged, fileChanges, lineDiff } from '../../../src/lib/acp-diff'
import { type AcpTimelineEntry, applyAcpTimelineUpdate } from '../../../src/lib/acp-session-helpers'
import { describeStep, relativePath, type ToolTimelineEntry } from '../../../src/lib/acp-step'
import { useAcpStore } from '../../../src/store/useAcpStore'
import { headline, toStages, toTurns, type WorkEntry } from '../acp-transcript'
import { toolContentText } from '../acp-view'

const EDIT = { type: 'diff', path: '/repo/a.ts', oldText: 'one\ntwo\nthree\n', newText: 'one\n2\nthree\nfour\n' }

function play(...updates: Array<Record<string, unknown>>): AcpTimelineEntry[] {
  return updates.reduce<AcpTimelineEntry[]>(
    (entries, update) =>
      applyAcpTimelineUpdate(entries, {
        kind: 'tool_call_update',
        sessionId: 's1',
        timestamp: 1,
        update: { toolCallId: 't1', ...update },
      } as AcpSessionUpdatePayload),
    [],
  )
}

describe('ACP transcript', () => {
  it('reads the output text ACP wraps in content blocks instead of dumping its JSON', () => {
    const content = [{ type: 'content', content: { type: 'text', text: '3 passed' } }]
    expect(toolContentText(content)).toBe('3 passed')
    expect(toolContentText([EDIT, { type: 'terminal', terminalId: 'x' }])).toBe('')
  })

  it('keeps the edit of a tool whose result only brings text', () => {
    const entries = play({ status: 'pending', content: [EDIT] }, { status: 'completed', rawOutput: 'saved' })
    expect(fileChanges(entries)).toMatchObject([{ path: '/repo/a.ts', added: 2, removed: 1 }])
  })

  it('does not count an edit that was refused or is still waiting', () => {
    expect(fileChanges(play({ status: 'pending', content: [EDIT] }))).toEqual([])
    expect(fileChanges(play({ status: 'failed', content: [EDIT] }))).toEqual([])
  })

  it('adds up several edits of the same file and new files', () => {
    const created = { type: 'diff', path: '/repo/b.ts', newText: 'x\ny\n' }
    const changes = fileChanges(play({ status: 'completed', content: [EDIT, EDIT, created] }))
    expect(changes.map((change) => [change.path, change.hunks.length])).toEqual([
      ['/repo/a.ts', 2],
      ['/repo/b.ts', 1],
    ])
    expect(changeTotals(changes)).toEqual({ added: 6, removed: 2 })
  })

  it('aligns unchanged lines and folds long unchanged runs', () => {
    expect(lineDiff('a\nb\nc', 'a\nc\nd').map((line) => `${line.kind}:${line.text}`)).toEqual([
      'same:a',
      'removed:b',
      'same:c',
      'added:d',
    ])
    const before = Array.from({ length: 20 }, (_, i) => `l${i}`)
    const folded = collapseUnchanged(lineDiff(before.join('\n'), [...before, 'new'].join('\n')))
    expect(folded[0]).toEqual({ kind: 'skipped', text: '17' })
    expect(folded).toHaveLength(5)
  })

  it('still reports every line when the change is too big to align', () => {
    const big = (prefix: string) => Array.from({ length: 600 }, (_, i) => `${prefix}${i}`).join('\n')
    const lines = lineDiff(big('a'), big('b'))
    expect(lines.filter((line) => line.kind === 'removed')).toHaveLength(600)
    expect(lines.filter((line) => line.kind === 'added')).toHaveLength(600)
  })

  it('groups consecutive steps into one work block per stretch and splits turns at each request', () => {
    const tool = (id: string): AcpTimelineEntry => ({
      id,
      type: 'tool',
      toolCallId: id,
      title: id,
      status: 'completed',
      timestamp: 1,
    })
    const turns = toTurns([
      { id: 'u1', type: 'user', text: 'a', timestamp: 1 },
      { id: 'th', type: 'thought', text: 'hm', timestamp: 1 },
      tool('t1'),
      { id: 'm1', type: 'message', text: 'ok', streaming: false, timestamp: 1 },
      tool('t2'),
      { id: 'u2', type: 'user', text: 'b', timestamp: 1 },
    ])
    expect(turns.map((turn) => turn.blocks.map((block) => block.type))).toEqual([
      ['entry', 'work', 'entry', 'work'],
      ['entry'],
    ])
  })

  it('shortens a path only when it is inside the project folder', () => {
    expect(relativePath('/repo/src/a.ts', '/repo/')).toBe('src/a.ts')
    expect(relativePath('/repo-other/a.ts', '/repo')).toBe('/repo-other/a.ts')
    expect(relativePath('c:\\Repo\\src\\a.ts', 'C:\\repo')).toBe('src\\a.ts')
  })

  // What OpenCode 1.19.6 really sends: a title that is just the tool's name, the data on the side.
  it.each([
    ['read', { title: 'read', locations: [{ path: '/repo/src/a.ts' }] }, ['a.ts', 'src']],
    ['edit', { title: 'edit', rawInput: { filePath: '/repo/a.ts', oldString: 'x' } }, ['a.ts', '']],
    ['search', { title: 'grep', rawInput: { pattern: 'rate', path: '/repo/src' } }, ['rate', 'src']],
    ['search', { title: 'glob', locations: [{ path: '/repo' }], rawInput: { pattern: '*.ts' } }, ['*.ts', '']],
    ['execute', { title: 'bash', rawInput: { command: ['pnpm', 'test'] } }, ['pnpm test', '']],
    ['read', { title: 'Read `notes`' }, ['Read notes', '']],
    ['other', { title: 'todowrite', rawInput: {} }, ['todowrite', '']],
  ])('says what a %s call acts on', (kind, call, [subject, where]) => {
    const tool: ToolTimelineEntry = {
      id: 't',
      type: 'tool',
      toolCallId: 't',
      status: 'pending',
      kind,
      timestamp: 1,
      ...call,
    }
    expect(describeStep(tool, '/repo')).toEqual({ family: kind, subject, where })
  })

  it('puts each tool under the thought that led to it, titled by its first sentence', () => {
    const tool = (id: string): WorkEntry => ({
      id,
      type: 'tool',
      toolCallId: id,
      title: id,
      status: 'completed',
      timestamp: 1,
    })
    const thought = (id: string, text: string): WorkEntry => ({ id, type: 'thought', text, timestamp: 1 })
    const stages = toStages([
      tool('t0'),
      thought('a', '**Check vrm.ts.** Then run it.'),
      tool('t1'),
      tool('t2'),
      thought('b', 'Done'),
    ])
    expect(stages.map((stage) => [headline(stage.thought), stage.tools.map((item) => item.id)])).toEqual([
      ['', ['t0']],
      ['Check vrm.ts.', ['t1', 't2']],
      ['Done', []],
    ])
  })

  // Opening the tab refreshed the list and dropped the delegate_code task the user came to watch.
  it('keeps a delegated task on screen when the saved sessions are listed', () => {
    useAcpStore.getState().reset()
    useAcpStore.getState().applySessionUpdate({
      kind: 'status',
      status: 'running',
      sessionId: 'delegate-1',
      agentId: 'claude',
      timestamp: 1,
    } as AcpSessionUpdatePayload)
    useAcpStore.getState().setSessions([{ id: 's1', status: 'ready' }])
    expect(useAcpStore.getState().sessions.map((session) => session.id)).toEqual(['delegate-1', 's1'])
  })
})
