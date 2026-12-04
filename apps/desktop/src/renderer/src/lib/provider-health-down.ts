import type { LLMProviderHealth } from '../../../shared/electron-api-system-types'

/** Bridge slice used by the provider-health indicator. */
export type ProviderHealthApi = {
  getProviderHealth: () => Promise<{ health: LLMProviderHealth[] }>
  onProviderHealth: (callback: (item: LLMProviderHealth) => void) => () => void
}

/**
 * Whether any provider is circuit-open. A read that started before the latest push is older than
 * that push, so its result is dropped (same ordering rule as `subscribeWindowFlag`).
 */
export function subscribeProviderDown(api: ProviderHealthApi, notify: (down: boolean) => void): () => void {
  let active = true
  let pushes = 0
  const load = () => {
    const pushesAtStart = pushes
    const isCurrent = () => active && pushes === pushesAtStart
    void api
      .getProviderHealth()
      .then(({ health }) => {
        if (isCurrent()) notify(health.some((item) => item.state === 'disabled'))
      })
      .catch(() => {
        if (isCurrent()) notify(false)
      })
  }
  load()
  const off = api.onProviderHealth((item) => {
    pushes += 1
    if (!active) return
    if (item.state === 'disabled') notify(true)
    else load()
  })
  return () => {
    active = false
    off()
  }
}
