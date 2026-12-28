import { describe, expect, it } from 'vitest'
import { barShapes, chartDecimals, chartPoints, countdownText, dayLabel, weekdayLabel } from '../widget-data'

const points = (...values: number[]) => values.map((value) => ({ label: '', value }))

describe('chartPoints', () => {
  it('leaves out what has no number instead of drawing a false zero', () => {
    const written = [{ label: 'seg', value: 3 }, { label: 'ter', value: null }, { label: 'qua', value: '4' }, 'qui']
    expect(chartPoints(written)).toEqual([{ label: 'seg', value: 3 }])
    expect(chartPoints({ path: '/gone' })).toEqual([])
  })
})

describe('chartDecimals', () => {
  it('shows the price of a cheap coin, and money as money', () => {
    expect(chartDecimals(points(0.00000308, 0.0000029))).toBe(8)
    expect(chartDecimals(points(0.5, 5.6487))).toBe(2)
    expect(chartDecimals(points(0, 0))).toBe(2)
  })
})

describe('barShapes', () => {
  it('starts at zero, so the lengths can be compared', () => {
    expect(barShapes(points(90, 100)).map(({ width }) => width)).toEqual([90, 100])
  })

  it('grows a negative to the left of the zero', () => {
    expect(barShapes(points(-50, 150))).toEqual([
      { left: 0, width: 25 },
      { left: 25, width: 75 },
    ])
  })

  it('draws nothing when everything is zero', () => {
    expect(barShapes(points(0, 0)).map(({ width }) => width)).toEqual([0, 0])
  })
})

describe('countdownText', () => {
  it.each([
    [5, '00:05'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [86_399, '23:59:59'],
  ])('is a clock below a day: %i s', (seconds, text) => {
    expect(countdownText(seconds, 'pt-BR')).toBe(text)
  })

  it('counts days when there are days', () => {
    expect(countdownText(2 * 86_400 + 3600, 'en-US')).toBe('2d 1h')
  })
})

describe('weekdayLabel', () => {
  it('names the day in the language of the reader, whatever the time zone', () => {
    expect(weekdayLabel('2026-12-28', 'pt-BR')).toBe('seg.')
    expect(weekdayLabel('2026-12-28', 'en-US')).toBe('Mon')
    expect(weekdayLabel('amanhã', 'pt-BR')).toBe('amanhã')
  })
})

describe('dayLabel', () => {
  it('writes a day in the order of the language, without moving it to another one', () => {
    expect(dayLabel('2026-12-01', 'pt-BR')).toBe('01/12')
    expect(dayLabel('2026-12-01', 'en-US')).toBe('12/01')
  })

  it.each(['seg', '2026', '2026-13-45', ''])('leaves %j as it was written', (label) => {
    expect(dayLabel(label, 'pt-BR')).toBe(label)
  })
})
