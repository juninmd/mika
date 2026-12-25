import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startFestiveAmbience } from '../festive-ambience'
import { FESTIVE_DATES } from '../festive-calendar'
import { type ScreenBurst, subscribeScreenBurst } from '../screen-burst'

const MINUTE = 60_000
let bursts: ScreenBurst[]
let unsubscribe: () => void

beforeEach(() => {
  vi.useFakeTimers()
  bursts = []
  unsubscribe = subscribeScreenBurst((burst) => bursts.push(burst))
})
afterEach(() => {
  unsubscribe()
  vi.useRealTimers()
})

describe('clima da data na tela', () => {
  it.each(FESTIVE_DATES)('%s aparece no primeiro minuto, sem som, e volta só minutos depois', (date) => {
    const stop = startFestiveAmbience(date)
    vi.advanceTimersByTime(MINUTE)
    expect(bursts).toHaveLength(1)
    expect(bursts[0].silent).toBe(true)
    vi.advanceTimersByTime(4 * MINUTE)
    expect(bursts).toHaveLength(1)
    vi.advanceTimersByTime(55 * MINUTE)
    expect(bursts.length).toBeGreaterThan(4)
    expect(bursts.length).toBeLessThan(13)
    stop()
  })

  it('para na hora quando a data acaba ou a pessoa desliga', () => {
    startFestiveAmbience('christmas')()
    vi.advanceTimersByTime(60 * MINUTE)
    expect(bursts).toEqual([])
  })
})
