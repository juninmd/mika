import type { AcpSessionMetadata, AcpSessionUpdatePayload, VTuberExpression } from '@mika/sdk/contracts'
import type { AcpTimelineEntry } from './acp-session-helpers'

// Mirrors what a delegated coding agent (Claude Code, Codex... over ACP) is doing on Mika's face.
// Mapping idea from Puppet's `acp/engine.zig` (MIT, Copyright (c) 2026 Somme4096).

/**
 * What the agents ask of her desk: `studying` reads along without typing, and `waiting` stops until the owner
 * answers a permission request.
 */
export type AcpDeskState = 'off' | 'working' | 'studying' | 'waiting'

/** ACP tool kinds that only take things in. */
const STUDY_KINDS = new Set(['read', 'search', 'fetch', 'think'])

function isStudying(timeline: readonly AcpTimelineEntry[] | undefined): boolean {
  const latest = timeline?.at(-1)
  if (latest?.type === 'tool') return STUDY_KINDS.has(latest.kind ?? '')
  return latest?.type === 'thought' || latest?.type === 'plan'
}

/** One waiting session outranks any number of working ones: only the owner can unblock it. */
export function acpDeskState(
  sessions: readonly Pick<AcpSessionMetadata, 'id' | 'status'>[],
  timelines: Readonly<Record<string, readonly AcpTimelineEntry[]>> = {},
): AcpDeskState {
  if (sessions.some(({ status }) => status === 'awaiting_permission')) return 'waiting'
  const active = sessions.filter(({ status }) => status === 'starting' || status === 'running')
  if (active.length === 0) return 'off'
  return active.every(({ id }) => isStudying(timelines[id])) ? 'studying' : 'working'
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
