import type { AcpSessionUpdatePayload } from '@mika/sdk/contracts'
import { describe, expect, it } from 'vitest'
import { acpAvatarCue } from '../acp-avatar-cue'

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
