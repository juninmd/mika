import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatSessionSummary, ChatSessionsResponse } from '../../../shared/electron-api-chat-types'
import { useChatSessionSync } from '../lib/chat-session-sync'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** Persisted conversation list + active id, shared by the session bar and the history panel. */
export function useChatSessions() {
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([])
  const [activeSessionId, setActiveSessionId] = useState('')
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const apply = useCallback((response: ChatSessionsResponse) => {
    if (!mountedRef.current) return
    setSessions(response.sessions)
    setActiveSessionId(response.activeSessionId)
  }, [])

  useEffect(() => {
    let cancelled = false
    const runtime = getElectronApi().runtime
    runtime
      .listChatSessions()
      .then((response) => {
        if (cancelled) return
        setSessions(response.sessions)
        setActiveSessionId(response.activeSessionId)
      })
      .catch((error: unknown) => rendererLog.warn('[ChatSessions] list failed', { error }))
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const syncFromStorage = useCallback(() => {
    getElectronApi()
      .runtime.listChatSessions()
      .then(apply)
      .catch((error: unknown) => rendererLog.warn('[ChatSessions] sync failed', { error }))
  }, [apply])
  useChatSessionSync(syncFromStorage)

  /** Runs one mutation against the bridge; applies the fresh list on success and `null` on failure. */
  const run = useCallback(
    async <T extends ChatSessionsResponse>(action: () => Promise<T>): Promise<T | null> => {
      setBusy(true)
      try {
        const response = await action()
        apply(response)
        return response
      } catch (error) {
        rendererLog.warn('[ChatSessions] action failed', { error })
        return null
      } finally {
        if (mountedRef.current) setBusy(false)
      }
    },
    [apply],
  )

  return { sessions, activeSessionId, ready, busy, run }
}
