import type { VTuberExpression } from '@mika/sdk/contracts'
import { useEffect, useRef } from 'react'
import { ACP_PERMISSION_CUE, acpAvatarCue } from '../lib/acp-avatar-cue'
import { getElectronApi } from '../lib/shell-api'

/** A cue holds while the agent keeps streaming the same kind of work, then her face relaxes. */
const ACP_CUE_HOLD_MS = 4000
const ACP_CUE_INTENSITY = 0.8

type Params = {
  /** She is talking herself: her own reply's expression wins over the agent's progress. */
  speaking: boolean
  setExpression: (expr: VTuberExpression, intensity?: number) => void
  scheduleExpressionReset: (fn: () => void, ms: number) => void
}

/** Her face follows the ACP agents she (or the owner) delegated work to: thinking, tools, failures, done. */
export function useAcpAvatarReactions({ speaking, setExpression, scheduleExpressionReset }: Params): void {
  const speakingRef = useRef(speaking)
  speakingRef.current = speaking

  useEffect(() => {
    const runtime = getElectronApi().runtime
    const show = (cue: VTuberExpression | null) => {
      if (!cue || speakingRef.current) return
      setExpression(cue, ACP_CUE_INTENSITY)
      scheduleExpressionReset(() => setExpression('neutral'), ACP_CUE_HOLD_MS)
    }
    const offUpdate = runtime.onAcpSessionUpdate((payload) => show(acpAvatarCue(payload)))
    const offPermission = runtime.onAcpPermissionRequest(() => show(ACP_PERMISSION_CUE))
    return () => {
      offUpdate?.()
      offPermission?.()
    }
  }, [setExpression, scheduleExpressionReset])
}
