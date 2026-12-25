import { toErrorMessage } from '@mika/sdk/utils/object'
import { useCallback, useState } from 'react'
import { rendererLog } from '../../src/lib/renderer-logger'
import { getElectronApi } from '../../src/lib/shell-api'

/** Opens the OS folder dialog, one at a time; closing it without choosing keeps the current folder. */
export function useFolderPicker(cwd: string, onPick: (cwd: string) => void, onError: (message: string | null) => void) {
  const [picking, setPicking] = useState(false)
  const pick = useCallback(async () => {
    setPicking(true)
    onError(null)
    try {
      const chosen = await getElectronApi().runtime.pickAcpFolder({ startIn: cwd.trim() || undefined })
      if (chosen) onPick(chosen)
    } catch (reason) {
      rendererLog.warn('[ACP] folder dialog failed', reason)
      onError(toErrorMessage(reason))
    } finally {
      setPicking(false)
    }
  }, [cwd, onPick, onError])
  return { picking, pick }
}
