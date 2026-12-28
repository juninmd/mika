import { t } from '@mika/sdk/i18n'
import { toDisplayError } from '@mika/sdk-ui'
import { useCallback, useEffect, useRef, useState } from 'react'
import { TOOL_APPROVAL_COUNTDOWN_SECONDS } from '../../../shared/tool-approval-constants'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

import { useChatStore } from '../store/useChatStore'
import { useUIStore } from '../store/useUIStore'

export interface PendingApproval {
  toolCallId: string
  toolName: string
  args: Record<string, unknown>
  /** Backend saw repeated one-time approvals of this exact action. */
  suggestAlways?: boolean
  /** The backend can store a permanent denial for this call; without it the control is not offered. */
  canDenyAlways?: boolean
  /** Dangerous or impossible to undo. */
  critical?: boolean
  /** Epoch ms when the backend stops waiting; it counts from the request, not from when the dialog shows. */
  expiresAt: number
}

export type ApprovalScope = 'once' | 'session' | 'always'

export function useToolApprovalGate(): {
  pending: PendingApproval | null
  approve: (scope?: ApprovalScope) => void
  /** `always === true` also blocks this exact action from now on (no further dialogs). */
  deny: (always?: boolean) => void
} {
  const [pending, setPending] = useState<PendingApproval | null>(null)
  const queueRef = useRef<PendingApproval[]>([])
  const currentRef = useRef<PendingApproval | null>(null)

  const showNext = useCallback(() => {
    // A request that waited its whole deadline behind another dialog was already denied.
    queueRef.current = queueRef.current.filter((entry) => entry.expiresAt > Date.now())
    const next = queueRef.current.shift() ?? null
    currentRef.current = next
    setPending(next)
    if (next) {
      useChatStore.getState().setAppStatus('confirming')
    } else {
      useChatStore.getState().setAppStatus((s) => (s === 'confirming' ? 'acting' : s))
    }
  }, [])

  const enqueue = useCallback(
    (entry: PendingApproval) => {
      queueRef.current.push(entry)
      if (currentRef.current === null) showNext()
    },
    [showNext],
  )

  const settle = useCallback(
    (toolCallId: string) => {
      queueRef.current = queueRef.current.filter((entry) => entry.toolCallId !== toolCallId)
      if (currentRef.current?.toolCallId === toolCallId) showNext()
    },
    [showNext],
  )

  useEffect(() => {
    let unsubscribe: (() => void) | null = null
    let unsubscribeSettled: (() => void) | null = null

    try {
      const api = getElectronApi()

      if (api?.runtime?.onToolApprovalRequest) {
        unsubscribe = api.runtime.onToolApprovalRequest((payload) => {
          enqueue({
            toolCallId: payload.toolCallId,
            toolName: payload.toolName,
            args: payload.args,
            suggestAlways: payload.suggestAlways === true,
            canDenyAlways: payload.canDenyAlways === true,
            critical: payload.critical === true,
            expiresAt: Date.now() + TOOL_APPROVAL_COUNTDOWN_SECONDS * 1000,
          })
        })
      }
      if (api?.runtime?.onToolApprovalSettled) {
        unsubscribeSettled = api.runtime.onToolApprovalSettled(({ toolCallId }) => settle(toolCallId))
      }
    } catch (err) {
      rendererLog.error('Failed to set up tool approval gate:', toDisplayError(err, String(err)))
    }

    return () => {
      if (unsubscribe) unsubscribe()
      if (unsubscribeSettled) unsubscribeSettled()
    }
  }, [enqueue, settle])

  const sendResponse = useCallback(
    (approved: boolean, scope: ApprovalScope = 'once') => {
      const current = currentRef.current
      if (!current) return

      try {
        const api = getElectronApi()
        if (api?.runtime?.sendToolApprovalResponse) {
          api.runtime.sendToolApprovalResponse(current.toolCallId, approved, scope)
        }
      } catch (err) {
        rendererLog.error(`Failed to send ${approved ? 'approval' : 'denial'} response`, {
          error: toDisplayError(err, String(err)),
        })
        queueRef.current.unshift(current)
        useUIStore.getState().addNotification('error', t('shell.approval.sendFailed'), t('shell.approval.title'))
      }

      showNext()
    },
    [showNext],
  )

  const approve = useCallback((scope: ApprovalScope = 'once') => sendResponse(true, scope), [sendResponse])

  // A click handler passes its event here: only a literal `true` means "never again".
  const deny = useCallback(
    (always?: boolean) => sendResponse(false, always === true ? 'always' : 'once'),
    [sendResponse],
  )

  return {
    pending,
    approve,
    deny,
  }
}
