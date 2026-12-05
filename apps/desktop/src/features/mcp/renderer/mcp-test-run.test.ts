import { describe, expect, it } from 'vitest'
import { createTestRunGate } from './mcp-test-run'

describe('createTestRunGate', () => {
  it('accepts the answer of the run that is still current', () => {
    const gate = createTestRunGate()
    const run = gate.bump()
    expect(gate.isCurrent(run)).toBe(true)
  })

  it('rejects a late answer once the config was edited, even if the edit reverted to the same values', () => {
    // A -> test starts on A -> user edits to B -> edits back to A: the answer for A is still about the
    // previous edit session, so showing it would label the current config with a stale ok/error.
    const gate = createTestRunGate()
    const run = gate.bump()
    gate.bump()
    gate.bump()
    expect(gate.isCurrent(run)).toBe(false)
  })

  it('rejects an older run once a newer test has started', () => {
    const gate = createTestRunGate()
    const first = gate.bump()
    const second = gate.bump()
    expect(gate.isCurrent(first)).toBe(false)
    expect(gate.isCurrent(second)).toBe(true)
  })
})
