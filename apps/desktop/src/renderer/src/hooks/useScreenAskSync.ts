import { useEffect } from 'react'
import { getElectronApi } from '../lib/shell-api'
import { useScreenAskStore } from '../store/useScreenAskStore'

/** O atalho global (Ctrl/Cmd+Shift+A) captura no backend e abre o seletor aqui. */
export function useScreenAskSync(): void {
  useEffect(() => {
    let runtime: ReturnType<typeof getElectronApi>['runtime']
    try {
      runtime = getElectronApi().runtime
    } catch {
      return
    }
    return runtime.onScreenAskOpen((payload) => useScreenAskStore.getState().openWith(payload))
  }, [])
}
