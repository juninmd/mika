import type { AcpAgent } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

/** Agentes prontos para responder: os já configurados e os que a varredura do PC acaba de achar. */
export function useAcpAgents() {
  const [agents, setAgents] = useState<AcpAgent[]>([])
  const [searching, setSearching] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const search = useCallback(async () => {
    setSearching(true)
    setError(null)
    try {
      const view = await getElectronApi().runtime.integrations({ action: 'detect-agents' })
      if ('acpAgents' in view) setAgents(view.acpAgents)
    } catch (e) {
      setError(toErrorMessage(e))
    } finally {
      setSearching(false)
    }
  }, [])

  useEffect(() => void search(), [search])

  return { agents, searching, error, search }
}
