import { describe, expect, it } from 'vitest'
import { getDevRuntimeError } from '../node-runtime-guard.mts'

describe('desktop dev runtime', () => {
  it.each(['26.14.0', '26.14.1', '26.15.0'] as const)('accepts Node.js LTS %s', (version) => {
    expect(getDevRuntimeError(version)).toBeNull()
  })

  it.each(['22.22.0', '24.23.0', '26.13.1'] as const)('blocks Node.js %s below the engines floor', (version) => {
    expect(getDevRuntimeError(version)).toContain('Node.js 26.14+ LTS')
  })
})
