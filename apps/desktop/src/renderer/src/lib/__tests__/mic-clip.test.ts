import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { recordMicClip } from '../mic-clip'

let data: Blob
class FakeRecorder {
  state = 'inactive'
  mimeType = 'audio/webm'
  ondataavailable: (event: { data: Blob }) => void = () => {}
  onstop: () => void = () => {}
  onerror: () => void = () => {}
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable({ data })
    this.onstop()
  }
}

function micStream() {
  const stop = vi.fn()
  return { stream: { getTracks: () => [{ stop }] } as unknown as MediaStream, closed: stop }
}

beforeEach(() => {
  data = new Blob(['som'])
  vi.useFakeTimers()
  vi.stubGlobal('MediaRecorder', FakeRecorder)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('recordMicClip', () => {
  it('ends by itself at the limit and closes the mic', async () => {
    const { stream, closed } = micStream()
    const clip = recordMicClip(stream, 5_000)
    await vi.advanceTimersByTimeAsync(4_999)
    expect(closed).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect((await clip.done).type).toBe('audio/webm')
    expect(closed).toHaveBeenCalled()
  })

  it('an empty recording is a failure, not a silent playback', async () => {
    data = new Blob([])
    const { stream, closed } = micStream()
    const clip = recordMicClip(stream, 5_000)
    clip.stop()
    await expect(clip.done).rejects.toThrow('empty')
    expect(closed).toHaveBeenCalled()
  })

  it('a webview that cannot record does not leave the mic open', () => {
    vi.stubGlobal(
      'MediaRecorder',
      class {
        constructor() {
          throw new Error('NotSupportedError')
        }
      },
    )
    const { stream, closed } = micStream()
    expect(() => recordMicClip(stream, 5_000)).toThrow('NotSupportedError')
    expect(closed).toHaveBeenCalled()
  })
})
