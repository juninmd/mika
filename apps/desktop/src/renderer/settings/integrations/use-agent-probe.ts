import type { AcpAgent, AcpProbeResult } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useState } from 'react'
import { getElectronApi } from '../../src/lib/shell-api'
import { type AgentChoice, probeChoices } from './agents-config'

type Choices = { models: AgentChoice[]; modes: AgentChoice[] }

/** "Testar" de um agente. As opções anunciadas sobrevivem a salvar; o resultado do teste, não. */
export function useAgentProbe(agentId: string) {
  const [probing, setProbing] = useState(false)
  const [result, setResult] = useState<AcpProbeResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [choices, setChoices] = useState<Choices>({ models: [], modes: [] })

  const clear = () => {
    setResult(null)
    setError(null)
  }

  /** Com `unsaved`, testa o que está na tela em vez do que está gravado. */
  const test = async (unsaved: AcpAgent | null) => {
    clear()
    setProbing(true)
    try {
      const next = await getElectronApi().runtime.probeAcpAgent(unsaved ? { agent: unsaved } : { agentId })
      setResult(next)
      if (next.ok) setChoices({ models: probeChoices(next, 'model'), modes: probeChoices(next, 'mode') })
    } catch (reason) {
      setError(toErrorMessage(reason))
    } finally {
      setProbing(false)
    }
  }

  return { probing, result, error, choices, test, clear }
}
