import { useEffect } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useUserThemeStore } from '../user-themes'

/** Lê a pasta de temas e relê a cada mudança de arquivo; sem a ponte, só os temas embutidos valem. */
export function useUserThemesSync(): void {
  useEffect(() => {
    let runtime: ReturnType<typeof getElectronApi>['runtime']
    try {
      runtime = getElectronApi().runtime
    } catch {
      return
    }
    const load = () =>
      runtime
        .getUserThemes()
        .then((list) => useUserThemeStore.getState().setList(list.dir, list.themes))
        .catch((err) => rendererLog.warn('[useUserThemesSync] pasta de temas não lida', err))
    void load()
    return runtime.onUserThemesChanged(() => void load())
  }, [])
}
