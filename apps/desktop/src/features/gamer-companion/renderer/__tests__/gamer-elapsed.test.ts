import { describe, expect, it } from 'vitest'
import { gameElapsedLabel } from '../gamer-elapsed'

const START = '2026-12-04T10:00:00.000Z'
const START_MS = Date.parse(START)

describe('gameElapsedLabel', () => {
  it('reports the time since the session started', () => {
    expect(gameElapsedLabel(START, START_MS + 10 * 60_000)).toBe('10min')
  })

  it('advances when the clock advances, so a running game does not look frozen', () => {
    const first = gameElapsedLabel(START, START_MS + 10 * 60_000)
    const later = gameElapsedLabel(START, START_MS + 11 * 60_000)
    expect(later).not.toBe(first)
    expect(later).toBe('11min')
  })

  it('never shows negative time when the start is in the future (clock skew)', () => {
    expect(gameElapsedLabel(START, START_MS - 5_000)).toBe('0min')
  })

  it('falls back to 0min for an unparseable start instead of showing NaN', () => {
    expect(gameElapsedLabel('not-a-date', START_MS)).toBe('0min')
  })
})
