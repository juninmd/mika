import type { AcpPermissionRequestPayload, AcpSessionMetadata, AcpSessionUpdatePayload } from '@mika/sdk/contracts'
import { create } from 'zustand'
import { type AcpAgentCommand, commandsAfterEvent } from '../lib/acp-agent-commands'
import {
  type AcpTimelineEntry,
  applyAcpTimelineUpdate,
  enqueuePermissionRequest,
  isDelegatedSession,
  mergeSessionMetadata,
  nextAcpId,
  upsertSessionMetadata,
} from '../lib/acp-session-helpers'

type AcpStoreState = {
  sessions: AcpSessionMetadata[]
  activeSessionId: string | null
  timelines: Record<string, AcpTimelineEntry[]>
  /** `/` commands each session's agent announced. */
  commands: Record<string, AcpAgentCommand[]>
  pendingPermissions: AcpPermissionRequestPayload[]
  setSessions: (sessions: AcpSessionMetadata[]) => void
  upsertSession: (meta: AcpSessionMetadata, select?: boolean) => void
  selectSession: (sessionId: string | null) => void
  addUserPrompt: (sessionId: string, text: string) => void
  applySessionUpdate: (payload: AcpSessionUpdatePayload) => void
  enqueuePermission: (request: AcpPermissionRequestPayload) => void
  removePermission: (requestId: string) => void
  /** The backend answers a session's pending permissions as cancelled when it cancels or closes it. */
  dropSessionPermissions: (sessionId: string) => void
  markPermissionResolved: (sessionId: string) => void
  reset: () => void
}

const EMPTY: Pick<AcpStoreState, 'sessions' | 'activeSessionId' | 'timelines' | 'commands' | 'pendingPermissions'> = {
  sessions: [],
  activeSessionId: null,
  timelines: {},
  commands: {},
  pendingPermissions: [],
}

export const useAcpStore = create<AcpStoreState>((set) => ({
  ...EMPTY,
  setSessions: (listed) =>
    set((state) => {
      // The backend list never has delegated tasks; replacing blindly dropped the one still running.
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
  selectSession: (activeSessionId) => set({ activeSessionId }),
  addUserPrompt: (sessionId, text) =>
    set((state) => ({
      timelines: {
        ...state.timelines,
        [sessionId]: [
          ...(state.timelines[sessionId] ?? []).map((entry) =>
            entry.type === 'message' && entry.streaming ? { ...entry, streaming: false } : entry,
          ),
          { id: nextAcpId('user'), type: 'user', text, timestamp: Date.now() },
        ],
      },
    })),
  applySessionUpdate: (payload) =>
    set((state) => {
      const commands = commandsAfterEvent(state.commands, payload)
      const sessions = state.sessions.map((session) => {
        if (session.id !== payload.sessionId) return session
        return mergeSessionMetadata(session, payload) ?? session
      })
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
          status: payload.kind === 'status' ? (payload.status ?? 'ready') : (previous?.status ?? 'ready'),
          updatedAt: payload.timestamp,
        }
        return { sessions: upsertSessionMetadata(sessions, synthetic), timelines, commands }
      }
      return { sessions, timelines, commands }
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
