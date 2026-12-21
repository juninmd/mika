import { describe, expect, it } from 'vitest'
import { editWhenArgs, formatDue, minutesUntilTomorrowAt9, quickWhenArgs, toHhMm } from '../reminder-time'

const t = (key: string) =>
  ({ 'settings.scheduler.due.today': 'hoje', 'settings.scheduler.due.tomorrow': 'amanhã' })[key] ?? key

describe('reminder quick chips', () => {
  // `atTime: "09:00"` rolls to tomorrow only once 9h has passed; at 08:00 it would fire TODAY.
  it('"amanhã 9h" lands on tomorrow even before 9h today', () => {
    const now = new Date(2026, 8, 28, 8, 0)
    expect(minutesUntilTomorrowAt9(now)).toBe(25 * 60)
    expect(quickWhenArgs('tomorrow9', now)).toEqual({ amount: 25 * 60, unit: 'minutes' })
  })

  it('relative chips map to the tool amount+unit', () => {
    const now = new Date(2026, 8, 28, 21, 54)
    expect(quickWhenArgs('in10m', now)).toEqual({ amount: 10, unit: 'minutes' })
    expect(quickWhenArgs('in1h', now)).toEqual({ amount: 1, unit: 'hours' })
  })
})

describe('reminder due label', () => {
  const now = new Date(2026, 8, 28, 20, 0)

  it('says today/tomorrow with HH:mm and never seconds', () => {
    const today = new Date(2026, 8, 28, 21, 54, 37).getTime()
    expect(formatDue(today, now, 'pt-BR', t)).toBe('hoje 21:54')
    expect(formatDue(new Date(2026, 8, 29, 9, 0).getTime(), now, 'pt-BR', t)).toBe('amanhã 09:00')
  })

  it('edits start from the reminder local HH:mm', () => {
    expect(toHhMm(new Date(2026, 8, 28, 7, 5).getTime())).toBe('07:05')
  })
})

// `atTime` alone means "the next HH:mm": editing the title of a reminder set for 25/12 moved it to today.
describe('editing a reminder keeps its day', () => {
  const now = new Date(2026, 11, 21, 12, 0)
  const dueAt = new Date(2026, 11, 25, 18, 30).getTime()

  it('same time: stays on 25/12 18:30', () => {
    expect(editWhenArgs('18:30', dueAt, now)).toEqual({ amount: (4 * 24 + 6) * 60 + 30, unit: 'minutes' })
  })

  it('new time: moves within the same day', () => {
    expect(editWhenArgs('09:00', dueAt, now)).toEqual({ amount: (3 * 24 + 21) * 60, unit: 'minutes' })
  })

  it('a day that already passed at the new time falls back to the next HH:mm', () => {
    const todayAt13 = new Date(2026, 11, 21, 13, 0).getTime()
    expect(editWhenArgs('08:00', todayAt13, now)).toEqual({ atTime: '08:00' })
  })
})
