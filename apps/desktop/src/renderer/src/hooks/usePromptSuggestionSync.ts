import { useEffect } from 'react'
import { usableSuggestion } from '../lib/next-prompt-chip'
import { getElectronApi } from '../lib/shell-api'
import { usePromptSuggestionStore } from '../store/usePromptSuggestionStore'

/** Guarda a sugestão do backend mesmo com o compositor fechado: ela chega depois do turno. */
export function usePromptSuggestionSync(): void {
  useEffect(() => {
    let runtime: ReturnType<typeof getElectronApi>['runtime']
    try {
      runtime = getElectronApi().runtime
    } catch {
      return
    }
    return runtime.onPromptSuggestion(({ text }) =>
      usePromptSuggestionStore.getState().setSuggestion(usableSuggestion(text)),
    )
  }, [])
}
