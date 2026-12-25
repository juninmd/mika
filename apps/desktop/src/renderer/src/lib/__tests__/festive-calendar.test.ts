import { describe, expect, it } from 'vitest'
import { FESTIVE_DATES, festiveDateOn, isFestiveLook, resolveFestiveLook } from '../festive-calendar'

const day = (year: number, month: number, date: number, hour = 12) => new Date(year, month - 1, date, hour)

describe('festive calendar', () => {
  it.each([
    ['christmas', 2026, 12, 1],
    ['christmas', 2026, 12, 25],
    ['christmas', 2026, 12, 30],
    ['new-year', 2026, 12, 31],
    ['new-year', 2027, 1, 1],
    ['geek-pride', 2027, 5, 25],
    ['festa-junina', 2027, 6, 11],
    ['valentines', 2027, 6, 12],
    ['festa-junina', 2027, 6, 13],
    ['festa-junina', 2027, 6, 30],
    ['halloween', 2027, 10, 25],
    ['halloween', 2027, 10, 31],
  ] as const)('%s on %i-%i-%i', (date, y, m, d) => {
    expect(festiveDateOn(day(y, m, d))).toBe(date)
  })

  // Published dates of Shrove Tuesday and Easter Sunday; 2038 is the latest Easter of the century, 2008 one of the earliest.
  it.each([
    [2008, [2, 5], [3, 23]],
    [2026, [2, 17], [4, 5]],
    [2027, [2, 9], [3, 28]],
    [2028, [2, 29], [4, 16]],
    [2038, [3, 9], [4, 25]],
  ] as const)('moves carnival and Easter with the moon in %i', (year, tuesday, sunday) => {
    expect(festiveDateOn(day(year, tuesday[0], tuesday[1]))).toBe('carnival')
    expect(festiveDateOn(day(year, tuesday[0], tuesday[1] + 1))).toBeNull()
    expect(festiveDateOn(day(year, tuesday[0], tuesday[1] - 3))).toBe('carnival')
    expect(festiveDateOn(day(year, tuesday[0], tuesday[1] - 4))).toBeNull()
    expect(festiveDateOn(day(year, sunday[0], sunday[1]))).toBe('easter')
    expect(festiveDateOn(day(year, sunday[0], sunday[1] - 2))).toBe('easter')
    expect(festiveDateOn(day(year, sunday[0], sunday[1] - 3))).toBeNull()
    expect(festiveDateOn(day(year, sunday[0], sunday[1] + 1))).toBeNull()
  })

  it.each([
    [2027, 1, 2],
    [2027, 5, 24],
    [2027, 7, 1],
    [2027, 10, 24],
    [2027, 11, 1],
    [2026, 11, 30],
  ])('has nothing on %i-%i-%i', (y, m, d) => {
    expect(festiveDateOn(day(y, m, d))).toBeNull()
  })

  it('turns at local midnight', () => {
    expect(festiveDateOn(new Date(2026, 11, 30, 23, 59, 59))).toBe('christmas')
    expect(festiveDateOn(new Date(2026, 11, 31, 0, 0, 0))).toBe('new-year')
    expect(festiveDateOn(new Date(2027, 0, 1, 23, 59, 59))).toBe('new-year')
    expect(festiveDateOn(new Date(2027, 0, 2, 0, 0, 0))).toBeNull()
  })
})

describe('festive look setting', () => {
  it('follows the calendar on auto, wears nothing on off and any date the owner picks', () => {
    expect(resolveFestiveLook('auto', day(2026, 12, 25))).toBe('christmas')
    expect(resolveFestiveLook('auto', day(2026, 8, 3))).toBeNull()
    expect(resolveFestiveLook('off', day(2026, 12, 25))).toBeNull()
    for (const date of FESTIVE_DATES) expect(resolveFestiveLook(date, day(2026, 8, 3))).toBe(date)
  })

  it('refuses values the config never had', () => {
    expect(isFestiveLook('christmas')).toBe(true)
    expect(isFestiveLook('natal')).toBe(false)
    expect(isFestiveLook(undefined)).toBe(false)
  })
})
