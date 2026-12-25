import { useEffect, useState } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** Three missed repeats of `useHeldCards`: the table was closed without saying so. */
const FORGOTTEN_MS = 95_000

/** Cards Mika holds while a truco match is open in another window; 0 hides the fan. */
export function useAvatarHeldCards(): number {
  const [count, setCount] = useState(0)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let unsubscribe: (() => void) | undefined
    try {
      unsubscribe = getElectronApi().runtime.onHeldCards((payload) => {
        clearTimeout(timer)
        setCount(payload.count)
        if (payload.count > 0) timer = setTimeout(() => setCount(0), FORGOTTEN_MS)
      })
    } catch (error) {
      rendererLog.debug('[useAvatarHeldCards] runtime indisponível, sem cartas na mão', { error })
    }
    return () => {
      clearTimeout(timer)
      unsubscribe?.()
    }
  }, [])

  return count
}
