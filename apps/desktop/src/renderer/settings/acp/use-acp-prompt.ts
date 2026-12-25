import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'
import { useAcpStore } from '../../src/store/useAcpStore'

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

export function useAcpPrompt(onRefused: (reason: unknown, text: string) => void) {
  return async (sessionId: string, text: string) => {
    const { addUserPrompt, markRunning } = useAcpStore.getState()
    addUserPrompt(sessionId, text)
    // Before the backend confirms, so a queued request cannot follow this one straight away.
    markRunning(sessionId)
    try {
      await getElectronApi().runtime.promptAcpSession({ sessionId, text })
    } catch (reason) {
      rendererLog.warn('[ACP] prompt failed', reason)
      onRefused(reason, text)
      await reloadSession(sessionId)
    }
  }
}
