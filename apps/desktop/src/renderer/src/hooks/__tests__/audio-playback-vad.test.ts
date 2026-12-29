import { afterEach, describe, expect, it, vi } from 'vitest'

const sendVadAudio = vi.fn()
vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { sendVadAudio } }),
}))
vi.mock('../../lib/renderer-logger', () => ({
  rendererLog: { debug: vi.fn(), warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

import { rendererLog } from '../../lib/renderer-logger'
import { computeAmplitude, createVadMessageHandler, logVadSetupFailure } from '../audio-playback-vad'

const sentAudio = () => sendVadAudio.mock.calls.flatMap(([payload]) => [...payload.samples])

afterEach(() => {
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('computeAmplitude — RMS used to decide barge-in sensitivity', () => {
  it('returns 0 for silence', () => {
    expect(computeAmplitude(new Float32Array([0, 0, 0]))).toBe(0)
  })

  it('returns the RMS of a constant signal', () => {
    expect(computeAmplitude(new Float32Array([0.5, 0.5, 0.5, 0.5]))).toBeCloseTo(0.5)
  })

  it('does not divide by zero on an empty buffer', () => {
    expect(computeAmplitude(new Float32Array([]))).toBe(0)
  })
})

describe('createVadMessageHandler — forwards mic frames to the main process', () => {
  it('ignores non-audio events but logs them', () => {
    const handler = createVadMessageHandler()
    handler({ data: { type: 'ready' } } as MessageEvent)
    expect(sendVadAudio).not.toHaveBeenCalled()
    expect(rendererLog.debug).toHaveBeenCalledWith('[VAD] Event: ready')
  })

  it('ignores an audio event with no samples', () => {
    const handler = createVadMessageHandler()
    handler({ data: { type: 'audio' } } as MessageEvent)
    expect(sendVadAudio).not.toHaveBeenCalled()
  })

  it('forwards samples with amplitude clamped to [0,1]', () => {
    const handler = createVadMessageHandler()
    const audio = new Float32Array([1, 1, 1, 1])
    handler({ data: { type: 'audio', audio } } as MessageEvent)
    expect(sendVadAudio).toHaveBeenCalledWith({ samples: audio, amplitude: 1, playing: false })
  })

  // The backend only knew when synthesis ended, seconds before playback did: talking over the
  // rest of Mika's answer never interrupted her.
  it('tells the backend whether Mika is still playing audio', () => {
    vi.useFakeTimers()
    let playing = true
    const handler = createVadMessageHandler(() => playing)
    const audio = new Float32Array([0.2])
    handler({ data: { type: 'audio', audio } } as MessageEvent)
    expect(sendVadAudio).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }))

    playing = false
    vi.advanceTimersByTime(20)
    handler({ data: { type: 'audio', audio } } as MessageEvent)
    expect(sendVadAudio).toHaveBeenLastCalledWith(expect.objectContaining({ playing: false }))
  })

  // A slow frame delivers what the microphone heard meanwhile all at once. A voice with holes is not heard as
  // one, but one call for each piece kept a busy computer busier: on the Windows runner the app stopped answering.
  it('joins the pieces that waited for a slow frame, without losing any', () => {
    vi.useFakeTimers().setSystemTime(1000)
    const handler = createVadMessageHandler()
    const pieces = [0.1, 0.2, 0.3, 0.4].map((level) => new Float32Array([level, -level]))
    for (const audio of pieces) handler({ data: { type: 'audio', audio } } as MessageEvent)
    vi.runAllTimers()
    expect(sentAudio()).toEqual(pieces.flatMap((piece) => [...piece]))
    expect(sendVadAudio).toHaveBeenCalledTimes(2)
  })

  it('forwards a piece at once when nothing is waiting', () => {
    vi.useFakeTimers().setSystemTime(1000)
    const handler = createVadMessageHandler()
    for (let i = 0; i < 3; i++) {
      handler({ data: { type: 'audio', audio: new Float32Array([0.1]) } } as MessageEvent)
      expect(sendVadAudio).toHaveBeenCalledTimes(i + 1)
      vi.advanceTimersByTime(20)
    }
  })

  // `vad_audio.rs` refuses a call with more than one second of audio.
  it('splits a long wait into calls that the backend accepts', () => {
    vi.useFakeTimers().setSystemTime(1000)
    const handler = createVadMessageHandler()
    const heard = Array.from({ length: 130 }, (_, i) => new Float32Array(320).fill(i / 256))
    for (const audio of heard) handler({ data: { type: 'audio', audio } } as MessageEvent)
    vi.runAllTimers()
    expect(sentAudio()).toEqual(heard.flatMap((piece) => [...piece]))
    for (const [payload] of sendVadAudio.mock.calls) expect(payload.samples.length).toBeLessThanOrEqual(16_000)
  })
})

describe('logVadSetupFailure — suppresses expected abort noise', () => {
  it('swallows an AbortError raised while tearing down', () => {
    logVadSetupFailure(new DOMException('aborted', 'AbortError'), true)
    expect(rendererLog.error).not.toHaveBeenCalled()
  })

  it('logs an AbortError that happens while still active — unexpected', () => {
    logVadSetupFailure(new DOMException('aborted', 'AbortError'), false)
    expect(rendererLog.error).toHaveBeenCalled()
  })

  it('logs a non-DOMException failure', () => {
    logVadSetupFailure(new Error('boom'), false)
    expect(rendererLog.error).toHaveBeenCalledWith('[VAD] Setup failed', { detail: 'Error: boom' })
  })
})
