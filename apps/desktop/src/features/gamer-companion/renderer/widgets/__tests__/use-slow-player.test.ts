// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SLOW_PLAYER_MS, useSlowPlayer } from '../use-slow-player'

describe('useSlowPlayer', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  function play(turn: object | null) {
    const onSlow = vi.fn()
    // A new callback on each render, as in the boards: it must not restart the wait.
    const { rerender } = renderHook((props: { turn: object | null }) => useSlowPlayer(props.turn, () => onSlow()), {
      initialProps: { turn },
    })
    return { onSlow, next: (turn: object | null) => rerender({ turn }) }
  }

  it('speaks once per stalled turn, however long the player takes', () => {
    const turn = {}
    const { onSlow, next } = play(turn)
    vi.advanceTimersByTime(SLOW_PLAYER_MS - 1)
    next(turn)
    expect(onSlow).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onSlow).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(SLOW_PLAYER_MS * 5)
    expect(onSlow).toHaveBeenCalledTimes(1)
  })

  it('starts over when the player moves and stays quiet on her own turn', () => {
    const { onSlow, next } = play({})
    vi.advanceTimersByTime(SLOW_PLAYER_MS - 1)
    next({})
    vi.advanceTimersByTime(SLOW_PLAYER_MS - 1)
    next(null)
    vi.advanceTimersByTime(SLOW_PLAYER_MS * 2)
    expect(onSlow).not.toHaveBeenCalled()
  })
})
