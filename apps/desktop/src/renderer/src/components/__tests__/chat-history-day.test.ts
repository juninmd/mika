import { describe, expect, it } from 'vitest'
import { dayHeading } from '../chat-history-day'

const at = (month: number, day: number, hour: number, year = 2026) => new Date(year, month - 1, day, hour).getTime()
const message = (timestamp: number) => ({ id: String(timestamp), role: 'user', content: 'oi', timestamp }) as const
const NOW = at(12, 24, 9)

describe('dayHeading', () => {
  it('opens each day once, by its distance from today', () => {
    expect(dayHeading(message(at(12, 24, 1)), undefined, 'pt-BR', NOW)).toBe('hoje')
    expect(dayHeading(message(at(12, 24, 8)), message(at(12, 24, 1)), 'pt-BR', NOW)).toBeNull()
    expect(dayHeading(message(at(12, 23, 23)), undefined, 'pt-BR', NOW)).toBe('ontem')
    expect(dayHeading(message(at(12, 21, 14)), undefined, 'pt-BR', NOW)).toBe('segunda-feira, 21 de dezembro')
  })

  it('says the year only when it is not the current one', () => {
    expect(dayHeading(message(at(1, 5, 14, 2025)), undefined, 'en-US', NOW)).toBe('Sunday, January 5, 2025')
  })

  it('counts calendar days, not periods of 24 hours', () => {
    expect(dayHeading(message(at(12, 24, 0)), message(at(12, 23, 23)), 'en-US', NOW)).toBe('today')
  })
})
