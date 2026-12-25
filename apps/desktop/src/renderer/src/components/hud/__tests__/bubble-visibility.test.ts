import { describe, expect, it } from 'vitest'
import { bubbleVisibility } from '../bubble-visibility'

const base = {
  bubblesOn: true,
  bubbleVisible: false,
  status: 'idle',
  toolRunning: false,
  density: 'full',
} as const

describe('bubbleVisibility', () => {
  it('bubbles off: neither her reply nor the step trace is drawn, whatever she is doing', () => {
    const off = { ...base, bubblesOn: false }
    expect(bubbleVisibility({ ...off, bubbleVisible: true, status: 'speaking' })).toEqual({
      speech: false,
      trace: false,
    })
    expect(bubbleVisibility({ ...off, status: 'thinking' })).toEqual({ speech: false, trace: false })
    expect(bubbleVisibility({ ...off, status: 'acting', toolRunning: true })).toEqual({ speech: false, trace: false })
  })

  it('a failed turn still shows with bubbles off: it carries the retry button', () => {
    expect(bubbleVisibility({ ...base, bubblesOn: false, status: 'error' }).speech).toBe(true)
  })

  it('bubbles on: the trace fills the slot only while her reply is not there', () => {
    expect(bubbleVisibility({ ...base, status: 'thinking' })).toEqual({ speech: false, trace: true })
    expect(bubbleVisibility({ ...base, status: 'thinking', bubbleVisible: true })).toEqual({
      speech: true,
      trace: false,
    })
  })

  it('a transparent window never gets the step trace', () => {
    expect(bubbleVisibility({ ...base, status: 'thinking', density: 'minimal' }).trace).toBe(false)
  })
})
