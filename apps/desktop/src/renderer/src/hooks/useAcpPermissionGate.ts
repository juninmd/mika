import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useState } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useAcpStore } from '../store/useAcpStore'

export function useAcpPermissionGate(sessionId?: string) {
  const pending = useAcpStore((state) => state.pendingPermissions)
  const request = sessionId ? (pending.find((item) => item.sessionId === sessionId) ?? null) : (pending[0] ?? null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const resolve = useCallback(
    async (optionId: string | null) => {
      if (!request) return
      setBusy(true)
      setError(null)
      try {
        await getElectronApi().runtime.resolveAcpPermission(
          optionId === null
            ? { requestId: request.requestId, cancelled: true }
            : { requestId: request.requestId, optionId },
        )
        useAcpStore.getState().removePermission(request.requestId)
        useAcpStore.getState().markPermissionResolved(request.sessionId)
      } catch (reason) {
        rendererLog.warn('[ACP] permission response failed', reason)
        setError(toErrorMessage(reason))
      } finally {
        setBusy(false)
      }
    },
    [request],
  )

  return { request, pendingCount: pending.length, busy, error, resolve }
}
