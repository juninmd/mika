import { describe, expect, it } from 'vitest'
import { fileTree, monthGrid, parts } from '../widget-shapes'

describe('parts', () => {
  it('adds up to the whole, biggest first, with the small ones together', () => {
    const slices = [5, 40, 1, 2, 30, 20, 2].map((value) => ({ label: `v${value}`, value }))
    const drawn = parts(slices, 'Outros')
    expect(drawn.map(({ label }) => label)).toEqual(['v40', 'v30', 'v20', 'v5', 'Outros'])
    expect(drawn.reduce((sum, { percent }) => sum + percent, 0)).toBeCloseTo(100)
    expect(drawn.at(-1)).toMatchObject({ value: 5, start: 95 })
  })

  it('has no slice for what cannot be a share of a whole', () => {
    expect(
      parts(
        [
          { label: 'a', value: 0 },
          { label: 'b', value: -3 },
        ],
        'Outros',
      ),
    ).toEqual([])
  })
})

describe('monthGrid', () => {
  it('puts the first day under its weekday', () => {
    // 1 December 2026 is a Tuesday.
    expect(monthGrid(2026, 12, 0)[0]).toEqual([null, null, 1, 2, 3, 4, 5])
    expect(monthGrid(2026, 12, 1)[0]).toEqual([null, 1, 2, 3, 4, 5, 6])
  })

  it('knows the leap year', () => {
    expect(monthGrid(2028, 2, 0).flat().at(-1)).toBeNull()
    expect(Math.max(...monthGrid(2028, 2, 0).flat().map(Number))).toBe(29)
    expect(Math.max(...monthGrid(2027, 2, 0).flat().map(Number))).toBe(28)
  })
})

describe('fileTree', () => {
  it('writes each folder once, whatever the separator', () => {
    expect(fileTree(['src/app/main.ts', 'src\\app\\log.ts', 'README.md', 'src/empty/'])).toEqual([
      { path: 'src', name: 'src', depth: 0, folder: true },
      { path: 'src/app', name: 'app', depth: 1, folder: true },
      { path: 'src/app/log.ts', name: 'log.ts', depth: 2, folder: false },
      { path: 'src/app/main.ts', name: 'main.ts', depth: 2, folder: false },
      { path: 'src/empty', name: 'empty', depth: 1, folder: true },
      { path: 'README.md', name: 'README.md', depth: 0, folder: false },
    ])
  })
})
