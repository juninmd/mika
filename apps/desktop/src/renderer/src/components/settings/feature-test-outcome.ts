export type TestOutcome = 'passed' | 'off' | 'failed'

/** A feature the user turned off answers `ok: false` too, but nothing is broken. */
export function testOutcome(result: { ok: boolean; off?: boolean }): TestOutcome {
  if (result.ok) return 'passed'
  return result.off ? 'off' : 'failed'
}

export function countOutcomes(results: { ok: boolean; off?: boolean }[]): Record<TestOutcome, number> {
  const counts = { passed: 0, off: 0, failed: 0 }
  for (const result of results) counts[testOutcome(result)] += 1
  return counts
}
