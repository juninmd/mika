import { describe, expect, it } from 'vitest'
import type { LLMProviderHealth } from '../../../../shared/electron-api-system-types'
import { type ProviderHealthApi, subscribeProviderDown } from '../provider-health-down'

function item(state: LLMProviderHealth['state']): LLMProviderHealth {
  return { key: 'k', provider: 'p', model: 'm', state, since: 0, failureCount: 0, fatal: false, surfaces: [] }
}

/** Controllable bridge: each read resolves only when the test says so. */
function fakeBridge() {
  const reads: Array<(health: LLMProviderHealth[]) => void> = []
  let listener: ((item: LLMProviderHealth) => void) | undefined
  const api: ProviderHealthApi = {
    getProviderHealth: () => new Promise((resolve) => reads.push((health) => resolve({ health }))),
    onProviderHealth: (callback) => {
      listener = callback
      return () => {}
    },
  }
  return {
    api,
    answerRead: (index: number, health: LLMProviderHealth[]) => reads[index]?.(health),
    push: (state: LLMProviderHealth['state']) => listener?.(item(state)),
  }
}

describe('subscribeProviderDown', () => {
  // Regression: a read issued before a `disabled` push used to resolve afterwards and clear the flag.
  it('keeps a pushed "disabled" when an older health read resolves later as healthy', async () => {
    const bridge = fakeBridge()
    const seen: boolean[] = []
    subscribeProviderDown(bridge.api, (down) => seen.push(down))
    bridge.push('disabled')
    bridge.answerRead(0, [item('healthy')])
    await Promise.resolve()
    await Promise.resolve()
    expect(seen).toEqual([true])
  })

  it('re-reads after a non-disabled push and applies that newer read', async () => {
    const bridge = fakeBridge()
    const seen: boolean[] = []
    subscribeProviderDown(bridge.api, (down) => seen.push(down))
    bridge.answerRead(0, [item('disabled')])
    await Promise.resolve()
    bridge.push('healthy')
    bridge.answerRead(1, [item('healthy')])
    await Promise.resolve()
    await Promise.resolve()
    expect(seen).toEqual([true, false])
  })
})
