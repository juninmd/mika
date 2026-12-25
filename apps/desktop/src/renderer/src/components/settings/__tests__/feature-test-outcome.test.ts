import { describe, expect, it } from 'vitest'
import { countOutcomes } from '../feature-test-outcome'

describe('countOutcomes', () => {
  // Regression: "Rodar todos" on a fresh install listed every feature the user never turned on as a failure.
  it('counts a switched-off feature apart from a broken one', () => {
    const results = [{ ok: true }, { ok: false, off: true }, { ok: false }]
    expect(countOutcomes(results)).toEqual({ passed: 1, off: 1, failed: 1 })
  })
})
