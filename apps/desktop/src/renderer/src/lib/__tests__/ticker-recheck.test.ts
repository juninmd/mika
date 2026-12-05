import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createRecheckTimer } from '../ticker-recheck'

// WebView2 does not always deliver focus/blur/visibilitychange, so a paused ticker must be
// re-evaluated by a timer, not only by events. These tests pin that the timer fires and re-arms.
describe('createRecheckTimer', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('fires once after the interval without any event', () => {
    const onFire = vi.fn()
    const timer = createRecheckTimer(onFire, 500)

    timer.arm()
    vi.advanceTimersByTime(499)
    expect(onFire).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onFire).toHaveBeenCalledTimes(1)
  })

  it('does not stack timers when armed repeatedly', () => {
    const onFire = vi.fn()
    const timer = createRecheckTimer(onFire, 500)

    timer.arm()
    timer.arm()
    timer.arm()
    vi.advanceTimersByTime(500)
    expect(onFire).toHaveBeenCalledTimes(1)
  })

  it('keeps polling when the callback re-arms (still paused)', () => {
    let fires = 0
    const timer = createRecheckTimer(() => {
      fires += 1
      if (fires < 3) timer.arm()
    }, 500)

    timer.arm()
    vi.advanceTimersByTime(1500)
    expect(fires).toBe(3)
  })

  it('disarm cancels a pending recheck', () => {
    const onFire = vi.fn()
    const timer = createRecheckTimer(onFire, 500)

    timer.arm()
    timer.disarm()
    vi.advanceTimersByTime(5000)
    expect(onFire).not.toHaveBeenCalled()
  })
})
