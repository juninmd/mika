import { toErrorMessage } from '@mika/sdk/utils/object'
import { useEffect, useRef } from 'react'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { useFestiveDate } from './useFestive'

/** Mika takes her photos in the main window, dressed as she is on the stage (`components/selfie`). */
export function useSelfieStudio(modelPath: string): void {
  const festive = useFestiveDate()
  const wardrobe = useRef({ modelPath, festive })
  wardrobe.current = { modelPath, festive }
  useEffect(() => {
    let runtime: ReturnType<typeof getElectronApi>['runtime']
    try {
      runtime = getElectronApi().runtime
    } catch {
      return
    }
    // One at a time: each photo loads a model of its own into the GPU.
    let last = Promise.resolve()
    return runtime.onSelfieRequest?.((request) => {
      last = last.then(async () => {
        try {
          const { takeSelfie } = await import('../components/selfie/selfie-studio')
          await runtime.deliverSelfie(request.id, await takeSelfie(request, wardrobe.current))
        } catch (error) {
          rendererLog.warn('[selfie] no photo', { error: toErrorMessage(error) })
          await runtime.failSelfie(request.id, toErrorMessage(error)).catch(() => {})
        }
      })
    })
  }, [])
}
