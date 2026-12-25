import type { AcpSessionMetadata } from '@mika/sdk/contracts'
import { useCallback, useEffect, useRef } from 'react'
import { isDelegatedSession } from '../../src/lib/acp-session-helpers'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import { useAcpStore } from '../../src/store/useAcpStore'

/** Brings back the open session's conversation, which lives in the backend and outlasts this window. */
export function useAcpHistory(session: AcpSessionMetadata | null) {
  const loaded = useRef(new Set<string>())

  const loadHistory = useCallback(async (sessionId: string) => {
    loaded.current.add(sessionId)
    const { beginHistory, endHistory } = useAcpStore.getState()
    beginHistory(sessionId)
    try {
      endHistory(sessionId, await getElectronApi().runtime.getAcpSessionHistory(sessionId))
    } catch (reason) {
      rendererLog.warn('[ACP] history unavailable', reason)
      loaded.current.delete(sessionId)
      endHistory(sessionId, null)
    }
  }, [])

  const pending = session && !isDelegatedSession(session) ? session.id : null
  useEffect(() => {
    if (pending && !loaded.current.has(pending)) void loadHistory(pending)
  }, [pending, loadHistory])

  return loadHistory
}
