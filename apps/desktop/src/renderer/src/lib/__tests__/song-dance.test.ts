import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DANCES, danceToSong } from '../song-dance'

describe('danceToSong', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  it('joins the song at once and keeps dancing, never the same dance twice in a row', () => {
    const danced: string[] = []
    const stop = danceToSong({ isFree: () => true, perform: (dance) => danced.push(dance) })
    expect(danced).toHaveLength(1)
    vi.advanceTimersByTime(120_000)
    stop()
    expect(danced.length).toBeGreaterThan(9)
    expect(danced.every((dance, i) => dance !== danced[i - 1] && DANCES.some((known) => known === dance))).toBe(true)
  })

  it('waits while someone needs her, joins in afterwards, and stops with the song', () => {
    let free = false
    const perform = vi.fn()
    const stop = danceToSong({ isFree: () => free, perform })
    vi.advanceTimersByTime(20_000)
    expect(perform).not.toHaveBeenCalled()
    free = true
    vi.advanceTimersByTime(2_000)
    expect(perform).toHaveBeenCalledTimes(1)
    stop()
    vi.advanceTimersByTime(60_000)
    expect(perform).toHaveBeenCalledTimes(1)
  })
})
