import { useEffect, useState } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** `undefined` while it loads, `null` when the photo is no longer kept, its data URL otherwise. */
export function useSelfiePhoto(address: string): string | null | undefined {
  const [photo, setPhoto] = useState<string | null>()
  useEffect(() => {
    let wanted = true
    setPhoto(undefined)
    getElectronApi()
      .runtime.getSelfie(address)
      .catch((error: unknown) => {
        rendererLog.warn('[selfie] photo not read', { error })
        return null
      })
      .then((found) => {
        if (wanted) setPhoto(found)
      })
    return () => {
      wanted = false
    }
  }, [address])
  return photo
}
