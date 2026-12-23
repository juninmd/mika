import type { IntegrationsRequest, IntegrationsView } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useState } from 'react'
import { getElectronApi } from '../../src/lib/shell-api'

const runtime = () => getElectronApi().runtime

/** Só `detect-agents` varre o PC: as outras respostas mantêm a última detecção. */
const keepDetected = (next: IntegrationsView) => (previous: IntegrationsView | null) => ({
  ...next,
  acpDetected: next.acpDetected ?? previous?.acpDetected,
})

/** Estado da aba Integrações: cada ação grava no backend e devolve a visão atualizada. */
export function useIntegrations() {
  const [view, setView] = useState<IntegrationsView | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    runtime()
      .integrations({ action: 'detect-agents' })
      .then(setView)
      .catch((e: unknown) => setError(toErrorMessage(e)))
  }, [])

  const run = useCallback(async (request: IntegrationsRequest): Promise<IntegrationsView | null> => {
    setBusy(true)
    setError(null)
    try {
      const next = await runtime().integrations(request)
      if ('api' in next) setView(keepDetected(next))
      setError(next.applyError ?? null)
      return next
    } catch (e) {
      setError(toErrorMessage(e))
      return null
    } finally {
      setBusy(false)
    }
  }, [])

  return { view, error, busy, run }
}
