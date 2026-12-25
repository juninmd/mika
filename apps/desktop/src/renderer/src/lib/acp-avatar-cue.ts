import type { AcpSessionMetadata, AcpSessionUpdatePayload, VTuberExpression } from '@mika/sdk/contracts'

// Mirrors what a delegated coding agent (Claude Code, Codex... over ACP) is doing on Mika's face.
// Mapping idea from Puppet's `acp/engine.zig` (MIT, Copyright (c) 2026 Somme4096).

/** What the agents ask of her desk: `waiting` stops the typing until the owner answers a permission request. */
export type AcpDeskState = 'off' | 'working' | 'waiting'

/** One waiting session outranks any number of working ones: only the owner can unblock it. */
export function acpDeskState(sessions: readonly Pick<AcpSessionMetadata, 'status'>[]): AcpDeskState {
  if (sessions.some(({ status }) => status === 'awaiting_permission')) return 'waiting'
  return sessions.some(({ status }) => status === 'starting' || status === 'running') ? 'working' : 'off'
}

/** The expression for one ACP stream event; `null` leaves her face alone (text chunks, plain progress). */
export function acpAvatarCue(payload: AcpSessionUpdatePayload): VTuberExpression | null {
  switch (payload.kind) {
    case 'agent_thought_chunk':
    case 'plan':
      return 'thinking'
    case 'tool_call':
      return 'determined'
    case 'tool_call_update':
      return payload.update?.status === 'failed' ? 'confused' : null
    case 'error':
      return 'surprised'
    case 'status':
      return statusCue(payload.status)
    default:
      return null
  }
}

function statusCue(status: string | undefined): VTuberExpression | null {
  if (status === 'completed') return 'happy'
  if (status === 'error') return 'surprised'
  return null
}

/** The agent asks the owner for permission: she turns to the user. */
export const ACP_PERMISSION_CUE: VTuberExpression = 'curious'
