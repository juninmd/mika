import { describe, expect, it } from 'vitest'
import { nextLevel, readLevels } from './topic-timing'

describe('nextLevel', () => {
  it('steps one level at a time and stops at both ends', () => {
    expect(nextLevel(0, 'later')).toBe(1)
    expect(nextLevel(4, 'later')).toBe(4)
    expect(nextLevel(1, 'good')).toBe(0)
    expect(nextLevel(-1, 'good')).toBe(-1)
  })
})

describe('readLevels', () => {
  it('keeps only known topics away from normal, inside the range', () => {
    expect(readLevels({ screen: 2, game: 0, chat: 99, people: 'x', weather: 3 })).toEqual({ screen: 2, chat: 4 })
    expect(readLevels(undefined)).toEqual({})
  })
})
