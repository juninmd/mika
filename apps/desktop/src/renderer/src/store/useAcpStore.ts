import type {
  AcpPermissionRequestPayload,
  AcpSessionHistory,
  AcpSessionMetadata,
  AcpSessionUpdatePayload,
} from '@mika/sdk/contracts'
import { create } from 'zustand'
import { type AcpAgentCommand, commandsAfterEvent } from '../lib/acp-agent-commands'
import {
  type AcpTimelineEntry,
  applyAcpTimelineUpdate,
  enqueuePermissionRequest,
  isDelegatedSession,
  mergeSessionMetadata,
  upsertSessionMetadata,
} from '../lib/acp-session-helpers'
import { type AcpUsage, usageAfterEvent } from '../lib/acp-usage'

type AcpStoreState = {
  sessions: AcpSessionMetadata[]
  activeSessionId: string | null
  timelines: Record<string, AcpTimelineEntry[]>
  usage: Record<string, AcpUsage>
  /** `/` commands each session's agent announced. */
  commands: Record<string, AcpAgentCommand[]>
  historyBuffers: Record<string, AcpSessionUpdatePayload[]>
  pendingPermissions: AcpPermissionRequestPayload[]
  setSessions: (sessions: AcpSessionMetadata[]) => void
  upsertSession: (meta: AcpSessionMetadata, select?: boolean) => void
  removeSession: (sessionId: string) => void
  selectSession: (sessionId: string | null) => void
  /** Live events are also kept aside until the history they may be missing from arrives. */
  beginHistory: (sessionId: string) => void
  /** Rebuilds the conversation from the backend log; null when it could not be read. */
  endHistory: (sessionId: string, history: AcpSessionHistory | null) => void
  markRunning: (sessionId: string) => void
  applySessionUpdate: (payload: AcpSessionUpdatePayload) => void
  enqueuePermission: (request: AcpPermissionRequestPayload) => void
  removePermission: (requestId: string) => void
  /** The backend answers a session's pending permissions as cancelled when it cancels or closes it. */
  dropSessionPermissions: (sessionId: string) => void
  markPermissionResolved: (sessionId: string) => void
  reset: () => void
}

const EMPTY: Pick<
  AcpStoreState,
  'sessions' | 'activeSessionId' | 'timelines' | 'usage' | 'commands' | 'historyBuffers' | 'pendingPermissions'
> = {
  sessions: [],
  activeSessionId: null,
  timelines: {},
  usage: {},
  commands: {},
  historyBuffers: {},
  pendingPermissions: [],
}

function bufferEvent(buffers: AcpStoreState['historyBuffers'], payload: AcpSessionUpdatePayload) {
  const buffer = buffers[payload.sessionId]
  return buffer ? { ...buffers, [payload.sessionId]: [...buffer, payload] } : buffers
}

export const useAcpStore = create<AcpStoreState>((set) => ({
  ...EMPTY,
  setSessions: (listed) =>
    set((state) => {
      // The backend does not list a delegated task that failed to open; replacing blindly dropped it.
      const delegated = state.sessions.filter(
        (session) => isDelegatedSession(session) && !listed.some((item) => item.id === session.id),
      )
      const sessions = [...delegated, ...listed]
      const kept = sessions.some((session) => session.id === state.activeSessionId)
      return { sessions, activeSessionId: kept ? state.activeSessionId : null }
    }),
  upsertSession: (meta, select = false) =>
    set((state) => ({
      sessions: upsertSessionMetadata(state.sessions, meta),
      activeSessionId: select ? meta.id : state.activeSessionId,
    })),
  removeSession: (sessionId) =>
    set((state) => {
      const { [sessionId]: _removed, ...timelines } = state.timelines
      return {
        timelines,
        sessions: state.sessions.filter((session) => session.id !== sessionId),
        activeSessionId: state.activeSessionId === sessionId ? null : state.activeSessionId,
      }
    }),
  selectSession: (activeSessionId) => set({ activeSessionId }),
  beginHistory: (sessionId) => set((state) => ({ historyBuffers: { ...state.historyBuffers, [sessionId]: [] } })),
  endHistory: (sessionId, history) =>
    set((state) => {
      const { [sessionId]: missed = [], ...historyBuffers } = state.historyBuffers
      if (!history) return { historyBuffers }
      const events = [
        ...history.events,
        ...missed.filter((event) => (event.seq ?? Number.POSITIVE_INFINITY) > history.lastSeq),
      ]
      const timelines = { ...state.timelines, [sessionId]: events.reduce(applyAcpTimelineUpdate, []) }
      const usage = events.reduce(usageAfterEvent, state.usage)
      const commands = events.reduce(commandsAfterEvent, state.commands)
      return { historyBuffers, timelines, usage, commands }
    }),
  markRunning: (sessionId) =>
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId ? { ...session, status: 'running' } : session,
      ),
    })),
  applySessionUpdate: (payload) =>
    set((state) => {
      const sessions = state.sessions.map((session) => {
        if (session.id !== payload.sessionId) return session
        return mergeSessionMetadata(session, payload) ?? session
      })
      const usage = usageAfterEvent(state.usage, payload)
      const commands = commandsAfterEvent(state.commands, payload)
      const historyBuffers = bufferEvent(state.historyBuffers, payload)
      const timeline = state.timelines[payload.sessionId] ?? []
      const timelines = {
        ...state.timelines,
        [payload.sessionId]: applyAcpTimelineUpdate(timeline, payload),
      }
      const previous = state.sessions.find((session) => session.id === payload.sessionId)
      const next = sessions.find((session) => session.id === payload.sessionId)
      if (!next && payload.agentId) {
        const synthetic: AcpSessionMetadata = {
          id: payload.sessionId,
          acpSessionId: payload.acpSessionId ?? payload.sessionId,
          agentId: payload.agentId,
          agentName: payload.agentName ?? payload.agentId,
          cwd: '',
          background: payload.sessionId.startsWith('delegate-'),
          status: payload.kind === 'status' ? (payload.status ?? 'ready') : (previous?.status ?? 'ready'),
          updatedAt: payload.timestamp,
        }
        return { sessions: upsertSessionMetadata(sessions, synthetic), timelines, usage, commands, historyBuffers }
      }
      return { sessions, timelines, usage, commands, historyBuffers }
    }),
  enqueuePermission: (request) =>
    set((state) => ({
      pendingPermissions: enqueuePermissionRequest(state.pendingPermissions, request),
      sessions: state.sessions.map((session) =>
        session.id === request.sessionId ? { ...session, status: 'awaiting_permission' } : session,
      ),
    })),
  dropSessionPermissions: (sessionId) =>
    set((state) => ({ pendingPermissions: state.pendingPermissions.filter((item) => item.sessionId !== sessionId) })),
  removePermission: (requestId) =>
    set((state) => ({
      pendingPermissions: state.pendingPermissions.filter((item) => item.requestId !== requestId),
    })),
  markPermissionResolved: (sessionId) =>
    set((state) => ({
      sessions: state.sessions.map((session) =>
        session.id === sessionId && session.status === 'awaiting_permission'
          ? { ...session, status: 'running' }
          : session,
      ),
    })),
  reset: () => set({ ...EMPTY }),
}))
