import type { AcpPermissionRequestPayload, AcpSessionMetadata, AcpSessionUpdatePayload } from '@mika/sdk/contracts'
import { mergeToolContent } from './acp-tool-content'

export type AcpPlanEntry = { content: string; status: string; priority?: string }

export type AcpTimelineEntry =
  | { id: string; type: 'user'; text: string; images?: string[]; files?: string[]; timestamp: number }
  | { id: string; type: 'message'; text: string; streaming: boolean; timestamp: number }
  | { id: string; type: 'thought'; text: string; timestamp: number }
  | {
      id: string
      type: 'tool'
      toolCallId: string
      title: string
      kind?: string | null
      status: string
      rawInput?: unknown
      content?: unknown
      locations?: unknown
      timestamp: number
    }
  | { id: string; type: 'plan'; entries: AcpPlanEntry[]; timestamp: number }
  | { id: string; type: 'error'; message: string; timestamp: number }

let sequence = 0

export function nextAcpId(prefix: string): string {
  sequence += 1
  return `${prefix}-${Date.now()}-${sequence}`
}

function updateField(update: Record<string, unknown> | undefined, key: string): unknown {
  return update?.[key]
}

function asText(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

function appendStreamingText(
  entries: AcpTimelineEntry[],
  type: 'message' | 'thought',
  text: string,
  timestamp: number,
): AcpTimelineEntry[] {
  const last = entries[entries.length - 1]
  if (last?.type === type && (last.type !== 'message' || last.streaming)) {
    return [...entries.slice(0, -1), { ...last, text: last.text + text }]
  }
  if (type === 'message') {
    return [...entries, { id: nextAcpId('message'), type, text, streaming: true, timestamp }]
  }
  return [...entries, { id: nextAcpId('thought'), type, text, timestamp }]
}

function applyToolEntry(
  entries: AcpTimelineEntry[],
  payload: AcpSessionUpdatePayload,
  timestamp: number,
): AcpTimelineEntry[] {
  const update = payload.update
  const toolCallId =
    asText(updateField(update, 'toolCallId')) ?? asText(payload.update?.toolCallId) ?? nextAcpId('tool')
  const index = entries.findIndex((entry) => entry.type === 'tool' && entry.toolCallId === toolCallId)
  const previous = index >= 0 && entries[index]?.type === 'tool' ? entries[index] : null
  const next: AcpTimelineEntry = {
    id: previous?.id ?? nextAcpId('tool'),
    type: 'tool',
    toolCallId,
    title: asText(updateField(update, 'title')) ?? previous?.title ?? toolCallId,
    kind: asText(updateField(update, 'kind')) ?? previous?.kind,
    status: asText(updateField(update, 'status')) ?? previous?.status ?? 'pending',
    rawInput: updateField(update, 'rawInput') ?? previous?.rawInput,
    content: mergeToolContent(previous?.content, updateField(update, 'content') ?? updateField(update, 'rawOutput')),
    locations: updateField(update, 'locations') ?? previous?.locations,
    timestamp: previous?.timestamp ?? timestamp,
  }
  if (index < 0) return [...entries, next]
  return [...entries.slice(0, index), next, ...entries.slice(index + 1)]
}

function planEntries(update: Record<string, unknown> | undefined): AcpPlanEntry[] {
  const raw = update?.entries
  if (!Array.isArray(raw)) return []
  return raw
    .filter((entry): entry is Record<string, unknown> => typeof entry === 'object' && entry !== null)
    .map((entry) => ({
      content: asText(entry.content) ?? '',
      status: asText(entry.status) ?? 'pending',
      priority: asText(entry.priority),
    }))
}

function applyPlanEntry(
  entries: AcpTimelineEntry[],
  payload: AcpSessionUpdatePayload,
  timestamp: number,
): AcpTimelineEntry[] {
  const plan: AcpTimelineEntry = {
    id: nextAcpId('plan'),
    type: 'plan',
    entries: planEntries(payload.update),
    timestamp,
  }
  const index = entries.map((entry) => entry.type).lastIndexOf('plan')
  if (index < 0) return [...entries, plan]
  return [...entries.slice(0, index), { ...plan, id: entries[index]?.id ?? plan.id }, ...entries.slice(index + 1)]
}

function markStreamingDone(entries: AcpTimelineEntry[]): AcpTimelineEntry[] {
  return entries.map((entry) => (entry.type === 'message' && entry.streaming ? { ...entry, streaming: false } : entry))
}

function applyTextChunk(entries: AcpTimelineEntry[], payload: AcpSessionUpdatePayload, timestamp: number) {
  const text = payload.text ?? ''
  if (!text) return entries
  const type = payload.kind === 'agent_message_chunk' ? 'message' : 'thought'
  return appendStreamingText(entries, type, text, timestamp)
}

function applyStatusEntry(entries: AcpTimelineEntry[], payload: AcpSessionUpdatePayload, timestamp: number) {
  if (payload.status === 'error') {
    const message = payload.error ?? payload.text ?? 'error'
    return [...entries, { id: nextAcpId('error'), type: 'error' as const, message, timestamp }]
  }
  if (payload.status !== 'running') return markStreamingDone(entries)
  return entries
}

/** Pure timeline transition for one isolated ACP stream event. */
export function applyAcpTimelineUpdate(
  entries: AcpTimelineEntry[],
  payload: AcpSessionUpdatePayload,
): AcpTimelineEntry[] {
  const timestamp = typeof payload.timestamp === 'number' ? payload.timestamp : Date.now()
  switch (payload.kind) {
    case 'agent_message_chunk':
    case 'agent_thought_chunk':
      return applyTextChunk(entries, payload, timestamp)
    case 'user_prompt':
      return [
        ...markStreamingDone(entries),
        {
          id: nextAcpId('user'),
          type: 'user',
          text: payload.text ?? '',
          images: payload.images,
          files: payload.files,
          timestamp,
        },
      ]
    case 'tool_call':
    case 'tool_call_update':
      return applyToolEntry(entries, payload, timestamp)
    case 'plan':
      return applyPlanEntry(entries, payload, timestamp)
    case 'error':
      return [
        ...entries,
        { id: nextAcpId('error'), type: 'error', message: payload.error ?? payload.text ?? 'error', timestamp },
      ]
    case 'status':
      return applyStatusEntry(entries, payload, timestamp)
    default:
      return entries
  }
}

/** Status from the wire normalized to the badge states shown in the sidebar and header. */
export function normalizeAcpStatus(status: string | undefined): string {
  if (!status) return 'idle'
  if (status === 'completed') return 'ready'
  if (status === 'config') return 'ready'
  if (status === 'starting' || status === 'resuming') return status
  return status
}

export function statusAfterEvent(previous: string, payload: AcpSessionUpdatePayload): string {
  if (payload.kind !== 'status') {
    // Only the window with the dialog knows the answer; for the others, the agent moving on is the answer.
    const movedOn = payload.kind === 'tool_call_update' || payload.kind === 'agent_message_chunk'
    return previous === 'awaiting_permission' && movedOn ? 'running' : previous
  }
  const next = normalizeAcpStatus(payload.status)
  if (next === 'ready' && (previous === 'running' || previous === 'cancelling' || previous === 'awaiting_permission')) {
    return 'ready'
  }
  if (next === 'ready' && payload.status === 'config' && previous === 'running') return previous
  return next
}

/** `delegate_code` runs open with `starting` and leave with `disconnected`; a resumed session does neither. */
function isBackgroundAfter(current: AcpSessionMetadata, payload: AcpSessionUpdatePayload): boolean {
  if (payload.kind !== 'status') return Boolean(current.background)
  if (payload.status === 'starting') return isDelegatedSession(current)
  return payload.status !== 'disconnected' && Boolean(current.background)
}

export function mergeSessionMetadata(
  current: AcpSessionMetadata | undefined,
  payload: AcpSessionUpdatePayload,
): AcpSessionMetadata | undefined {
  if (!current) return undefined
  const nextStatus = statusAfterEvent(current.status, payload)
  return {
    ...current,
    status: nextStatus,
    background: isBackgroundAfter(current, payload),
    acpSessionId: payload.acpSessionId || current.acpSessionId,
    title: payload.title ?? current.title,
    model: payload.model ?? current.model,
    mode: payload.mode ?? current.mode,
    preset: payload.preset ?? current.preset,
    updatedAt: typeof payload.timestamp === 'number' ? payload.timestamp : current.updatedAt,
  }
}

export function upsertSessionMetadata(sessions: AcpSessionMetadata[], meta: AcpSessionMetadata): AcpSessionMetadata[] {
  const index = sessions.findIndex((item) => item.id === meta.id)
  if (index < 0) return [meta, ...sessions]
  return [...sessions.slice(0, index), meta, ...sessions.slice(index + 1)]
}

export function enqueuePermissionRequest(
  pending: AcpPermissionRequestPayload[],
  request: AcpPermissionRequestPayload,
): AcpPermissionRequestPayload[] {
  if (pending.some((item) => item.requestId === request.requestId)) return pending
  return [...pending, request]
}

/** Task Mika handed over with `delegate_code`; once it ends it can be resumed like any saved session. */
export function isDelegatedSession(session: AcpSessionMetadata): boolean {
  return session.id.startsWith('delegate-')
}

/** The agent never opened this delegated task, so there is no conversation to go back to. */
export function neverOpened(session: AcpSessionMetadata): boolean {
  return isDelegatedSession(session) && !session.acpSessionId
}

/** Conversation name: the saved one, then the first request, then the report preview, then the agent. */
export function sessionTitle(session: AcpSessionMetadata, timeline: AcpTimelineEntry[] = []): string {
  if (session.title) return session.title
  const request = timeline.find((entry) => entry.type === 'user')
  const text = request?.type === 'user' ? request.text : session.historySummary?.lastReportPreview
  const line = text?.split('\n').find((item) => item.trim())
  return line?.trim() || session.agentName || session.agentId || session.id
}

export function readsImages(session: AcpSessionMetadata): boolean {
  const prompt = session.capabilities?.promptCapabilities as { image?: unknown } | null | undefined
  return prompt?.image === true
}

export function isLiveStatus(status: string | undefined): boolean {
  return status === 'ready' || status === 'running' || status === 'cancelling' || status === 'awaiting_permission'
}

export function canPrompt(status: string | undefined): boolean {
  return status === 'ready' || status === 'cancelled' || status === 'completed'
}
