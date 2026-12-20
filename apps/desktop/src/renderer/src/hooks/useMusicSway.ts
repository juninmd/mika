import { useEffect, useState } from 'react'
import { prefersReducedMotion } from '../lib/effect-quality'
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

/** `character.musicSway` (missing counts as on), following live changes; off under reduced motion. */
export function useMusicSway(): boolean {
  const [enabled, setEnabled] = useState(true)

  useEffect(() => {
    let eAPI: ReturnType<typeof getElectronApi>
    try {
      eAPI = getElectronApi()
    } catch {
      return
    }
    let alive = true
    eAPI.runtime
      .getSettingsConfig()
      .then(({ config }) => {
        const character = config.character as Record<string, unknown> | undefined
        if (alive) setEnabled(character?.musicSway !== false)
      })
      .catch((error: unknown) => rendererLog.debug('[useMusicSway] config indisponível, balanço ligado', { error }))
    const unsubscribe = eAPI.runtime.onConfigChanged((change) => {
      if (change.path === 'character.musicSway') setEnabled(change.value !== false)
    })
    return () => {
      alive = false
      unsubscribe?.()
    }
  }, [])

  return enabled && !prefersReducedMotion()
}
