import type { AcpProbeResult } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useState } from 'react'
import { getElectronApi } from '../../src/lib/shell-api'

type AgentProbeState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ok'; result: AcpProbeResult }
  | { status: 'error'; error: string }

/** Starts the chosen agent once, without a session, to see that it answers and what it offers. */
export function useAgentProbe(agentId: string, cwd: string, preset: string) {
  const [probe, setProbe] = useState<AgentProbeState>({ status: 'idle' })

  const probeAgent = useCallback(async () => {
    if (!agentId) return
    setProbe({ status: 'loading' })
    try {
      const result = await getElectronApi().runtime.probeAcpAgent({
        agentId,
        cwd: cwd.trim() || undefined,
        preset: preset.trim() || undefined,
      })
      setProbe(result.ok ? { status: 'ok', result } : { status: 'error', error: result.error ?? '' })
    } catch (reason) {
      setProbe({ status: 'error', error: toErrorMessage(reason) })
    }
  }, [agentId, cwd, preset])

  const resetProbe = useCallback(() => setProbe({ status: 'idle' }), [])
  return { probe, probeAgent, resetProbe }
}
