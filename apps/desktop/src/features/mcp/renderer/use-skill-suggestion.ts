import type { SkillSuggestion } from '@mika/sdk/contracts'
import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useEffect, useState } from 'react'
import { getElectronApi } from '../../../renderer/src/lib/shell-api'

const runtime = () => getElectronApi().runtime

/** Skill que a Mika propôs depois de uma correção: lê a pendente, ouve as novas, salva ou descarta. */
export function useSkillSuggestion(onSaved: () => void) {
  const [suggestion, setSuggestion] = useState<SkillSuggestion | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    runtime()
      .getSkillSuggestion()
      .then((pending) => alive && setSuggestion(pending))
      .catch((e: unknown) => alive && setError(toErrorMessage(e)))
    const unsubscribe = runtime().onSkillSuggestion((payload) => setSuggestion(payload.suggestion))
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  const act = useCallback(
    async (save: boolean) => {
      setError(null)
      try {
        await (save ? runtime().saveSkillSuggestion() : runtime().dismissSkillSuggestion())
        setSuggestion(null)
        if (save) onSaved()
      } catch (e) {
        setError(toErrorMessage(e))
      }
    },
    [onSaved],
  )

  return { suggestion, error, save: () => act(true), dismiss: () => act(false) }
}
