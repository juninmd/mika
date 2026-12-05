import { describe, expect, it } from 'vitest'
import type { LLMProviderHealth } from '../../../../../shared/electron-api-system-types'
import {
  isVisionOnlyFailure,
  type ProviderHealthState,
  providerHealthPresentation,
  reduceProviderHealth,
} from '../ProviderHealthBanner'

const entry = (fatal: boolean, surfaces: string[] = []): LLMProviderHealth => ({
  key: 'ollama:llama3',
  provider: 'ollama',
  model: 'llama3',
  state: 'disabled',
  since: 0,
  failureCount: 3,
  fatal,
  surfaces,
})

describe('providerHealthPresentation', () => {
  it('marks a fatal entry as needing user action (wrong key/model, no auto-retry)', () => {
    expect(providerHealthPresentation(entry(true))).toEqual({
      variant: 'error',
      badgeKey: 'shell.providerHealth.fatalBadge',
      hintKey: 'shell.providerHealth.fatalHint',
    })
  })

  it('marks a transient entry as retrying automatically with cooldown', () => {
    expect(providerHealthPresentation(entry(false))).toEqual({
      variant: 'warn',
      badgeKey: 'shell.providerHealth.transientBadge',
      hintKey: 'shell.providerHealth.transientHint',
    })
  })
})

// Race: um snapshot pedido antes de um evento não pode sobrescrever o evento mais novo.
describe('reduceProviderHealth', () => {
  const empty: ProviderHealthState = { version: 0, disabled: [] }
  const other = { ...entry(false), key: 'openrouter:x', provider: 'openrouter', model: 'x' }

  it('keeps an event that arrived while a snapshot was in flight', () => {
    const requestedAt = empty.version
    const afterEvent = reduceProviderHealth(empty, { type: 'event', item: entry(false), version: 1 })
    const stale = reduceProviderHealth(afterEvent, { type: 'snapshot', health: [], requestedAt })
    expect(stale.disabled.map((item) => item.key)).toEqual(['ollama:llama3'])
  })

  it('applies a snapshot requested after the latest event', () => {
    const afterEvent = reduceProviderHealth(empty, { type: 'event', item: entry(false), version: 1 })
    const fresh = reduceProviderHealth(afterEvent, { type: 'snapshot', health: [other], requestedAt: 1 })
    expect(fresh.disabled.map((item) => item.key)).toEqual(['openrouter:x'])
  })

  it('removes an entry whose event reports it is no longer disabled', () => {
    const withEntry = reduceProviderHealth(empty, { type: 'event', item: entry(false), version: 1 })
    const recovered = reduceProviderHealth(withEntry, {
      type: 'event',
      item: { ...entry(false), state: 'healthy' },
      version: 2,
    })
    expect(recovered.disabled).toEqual([])
  })

  it('keeps only disabled rows from a snapshot', () => {
    const snap = reduceProviderHealth(empty, {
      type: 'snapshot',
      health: [entry(false), { ...other, state: 'healthy' }],
      requestedAt: 0,
    })
    expect(snap.disabled.map((item) => item.key)).toEqual(['ollama:llama3'])
  })
})

// WP9 item 6: uma falha só de visão precisa ser identificável separada de uma falha de chat quando
// o mesmo par provider:model serve as duas superfícies (defects.md vision P2).
describe('isVisionOnlyFailure', () => {
  it('is true when every surface that failed is vision', () => {
    expect(isVisionOnlyFailure(entry(false, ['vision']))).toBe(true)
  })

  it('is false when chat also failed on the same pair', () => {
    expect(isVisionOnlyFailure(entry(false, ['vision', 'chat']))).toBe(false)
  })

  it('is false when only chat failed', () => {
    expect(isVisionOnlyFailure(entry(false, ['chat']))).toBe(false)
  })

  it('is false with no surfaces recorded (older entry shape)', () => {
    expect(isVisionOnlyFailure(entry(false, []))).toBe(false)
  })
})
