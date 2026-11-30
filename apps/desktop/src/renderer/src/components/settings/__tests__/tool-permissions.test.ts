import { describe, expect, it } from 'vitest'
import { frequentApprovals, onceCountsWithout } from '../tool-permissions'

const config = (brain: Record<string, unknown>) => ({ brain })

describe('frequentApprovals', () => {
  it('lists only actions approved at least twice, most frequent first', () => {
    const frequent = frequentApprovals(
      config({ toolOnceApprovals: { 'desktop:launch:steam': 1, 'desktop:launch:calc.exe': 2, export_data: 5 } }),
    )
    expect(frequent.map((entry) => [entry.key, entry.count])).toEqual([
      ['export_data', 5],
      ['desktop:launch:calc.exe', 2],
    ])
    expect(frequent[1]).toMatchObject({ tool: 'desktop', action: 'launch', target: 'calc.exe' })
  })

  // An action already allowed or blocked for good has nothing left to suggest.
  it('skips actions that already have a permanent decision', () => {
    const frequent = frequentApprovals(
      config({
        toolOnceApprovals: { a: 3, b: 3, c: 3 },
        autoApproveTools: ['a'],
        autoDenyTools: ['b'],
      }),
    )
    expect(frequent.map((entry) => entry.key)).toEqual(['c'])
  })

  it('ignores a malformed counter instead of listing it', () => {
    expect(frequentApprovals(config({ toolOnceApprovals: { a: '9', b: null } }))).toEqual([])
    expect(frequentApprovals({})).toEqual([])
  })
})

describe('onceCountsWithout', () => {
  it('drops only the decided key', () => {
    expect(onceCountsWithout(config({ toolOnceApprovals: { a: 2, b: 4 } }), 'a')).toEqual({ b: 4 })
  })
})
