import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import type { AcpRequest } from '../../src/store/useAcpQueueStore'
import { useAcpStore } from '../../src/store/useAcpStore'
import { promptPayload } from './prompt-attachments'

/** A request refused before the backend emitted any event leaves the local status behind. */
async function reloadSession(sessionId: string) {
  try {
    const { sessions } = await getElectronApi().runtime.listAcpSessions()
    const meta = sessions.find((session) => session.id === sessionId)
    if (meta) useAcpStore.getState().upsertSession(meta)
  } catch (reason) {
    rendererLog.warn('[ACP] session reload failed', reason)
  }
}

export function useAcpPrompt(onRefused: (reason: unknown, request: AcpRequest) => void) {
  return async (sessionId: string, request: AcpRequest) => {
    const session = useAcpStore.getState().sessions.find((item) => item.id === sessionId)
    // Before the backend confirms, so a queued request cannot follow this one straight away.
    useAcpStore.getState().markRunning(sessionId)
    try {
      await getElectronApi().runtime.promptAcpSession({ sessionId, ...promptPayload(session, request) })
    } catch (reason) {
      rendererLog.warn('[ACP] prompt failed', reason)
      onRefused(reason, request)
      await reloadSession(sessionId)
    }
  }
}
