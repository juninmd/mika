import type { AcpSessionUpdatePayload } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { acpAvatarCue, acpDeskState } from '../acp-avatar-cue'
import { statusAfterEvent } from '../acp-session-helpers'

const event = (kind: string, extra: Partial<AcpSessionUpdatePayload> = {}) =>
  ({ sessionId: 's1', kind, ...extra }) as AcpSessionUpdatePayload

describe('acpAvatarCue', () => {
  it.each([
    ['agent_thought_chunk', {}, 'thinking'],
    ['plan', {}, 'thinking'],
    ['tool_call', {}, 'determined'],
    ['tool_call_update', { update: { status: 'failed' } }, 'confused'],
    ['error', {}, 'surprised'],
    ['status', { status: 'error' }, 'surprised'],
    ['status', { status: 'completed' }, 'happy'],
  ] as const)('%s %j shows %s', (kind, extra, expected) => {
    expect(acpAvatarCue(event(kind, extra))).toBe(expected)
  })

  // Text chunks stream dozens of times a second, and a finished tool or a running status is not news:
  // reacting to them would keep resetting her face.
  it.each([
    ['agent_message_chunk', {}],
    ['tool_call_update', { update: { status: 'completed' } }],
    ['tool_call_update', { update: { status: 'in_progress' } }],
    ['status', { status: 'running' }],
    ['status', { status: 'cancelled' }],
    ['available_commands_update', {}],
  ] as const)('%s %j leaves her face alone', (kind, extra) => {
    expect(acpAvatarCue(event(kind, extra))).toBeNull()
  })
})

describe('acpDeskState', () => {
  it('works while an agent runs, and stops for the owner when any of them waits for permission', () => {
    expect(acpDeskState([])).toBe('off')
    expect(acpDeskState([{ status: 'completed' }, { status: 'closed' }])).toBe('off')
    expect(acpDeskState([{ status: 'starting' }])).toBe('working')
    expect(acpDeskState([{ status: 'running' }])).toBe('working')
    expect(acpDeskState([{ status: 'running' }, { status: 'awaiting_permission' }])).toBe('waiting')
  })
})

describe('statusAfterEvent', () => {
  // The answer is given in one window; the avatar's window only sees the agent carry on.
  it('leaves the wait once the agent moves on, not while it still explains the request', () => {
    expect(statusAfterEvent('awaiting_permission', event('agent_thought_chunk'))).toBe('awaiting_permission')
    expect(statusAfterEvent('awaiting_permission', event('tool_call_update'))).toBe('running')
    expect(statusAfterEvent('awaiting_permission', event('agent_message_chunk'))).toBe('running')
    expect(statusAfterEvent('ready', event('tool_call_update'))).toBe('ready')
  })
})
