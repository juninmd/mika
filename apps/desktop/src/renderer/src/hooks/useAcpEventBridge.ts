import { useEffect } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useAcpStore } from '../store/useAcpStore'

let listeners = 0
let unsubscribers: Array<() => void> = []

function subscribeAcpEvents(): () => void {
  if (listeners++ > 0) return release
  try {
    const runtime = getElectronApi().runtime
    const offUpdate = runtime.onAcpSessionUpdate((payload) => useAcpStore.getState().applySessionUpdate(payload))
    const offPermission = runtime.onAcpPermissionRequest((payload) => useAcpStore.getState().enqueuePermission(payload))
    unsubscribers = [offUpdate, offPermission]
  } catch (error) {
    rendererLog.warn('[ACP] event bridge unavailable', error)
    unsubscribers = []
  }
  return release
}

function release(): void {
  listeners = Math.max(0, listeners - 1)
  if (listeners > 0) return
  for (const off of unsubscribers.splice(0)) off()
}

/** Subscribes this window to ACP streaming + permission events once (refcounted across mounts). */
export function useAcpEventBridge(): void {
  useEffect(() => subscribeAcpEvents(), [])
}
