import { afterEach, describe, expect, it, vi } from 'vitest'
import { playTestTone } from '../test-tone'

function stubContext(setSinkId?: (id: string) => Promise<void>, resume = async () => {}) {
  const log: string[] = []
  const param = { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }
  class FakeContext {
    currentTime = 0
    destination = {}
    setSinkId = setSinkId && (async (id: string) => setSinkId(id).then(() => void log.push(`sink:${id}`)))
    createGain = () => ({ gain: param, connect: () => {} })
    createOscillator = () => {
      const osc = {
        type: '',
        frequency: param,
        onended: () => {},
        connect: (next: unknown) => next,
        start: () => log.push('start'),
        stop: () => queueMicrotask(() => osc.onended()),
      }
      return osc
    }
    resume = resume
    async close() {
      log.push('close')
    }
  }
  vi.stubGlobal('AudioContext', FakeContext)
  return log
}

afterEach(() => vi.unstubAllGlobals())

describe('playTestTone', () => {
  // Regression: the sink change was not awaited, so the tone could start on the default device.
  it('switches the device before the tone starts', async () => {
    const log = stubContext(async () => {})
    await playTestTone('headset')
    expect(log).toEqual(['sink:headset', 'start', 'close'])
  })

  // Regression: a device that refuses the route was swallowed and the test "passed" on another speaker.
  it.each([
    ['the device refuses', async () => Promise.reject(new Error('NotFoundError'))],
    ['the webview cannot choose outputs', undefined],
  ])('rejects without playing elsewhere when %s', async (_name, setSinkId) => {
    const log = stubContext(setSinkId)
    await expect(playTestTone('headset')).rejects.toThrow()
    expect(log).toEqual(['close'])
  })

  // Regression: a busy or unplugged device never settles, and the button stayed disabled forever.
  it('gives up on a device that never starts', async () => {
    vi.useFakeTimers()
    const log = stubContext(undefined, () => new Promise(() => {}))
    const result = expect(playTestTone('default')).rejects.toThrow('did not start')
    await vi.runAllTimersAsync()
    await result
    vi.useRealTimers()
    expect(log).toEqual(['close'])
  })

  it('plays on the system default without touching the route', async () => {
    const log = stubContext(undefined)
    await playTestTone('default')
    expect(log).toEqual(['start', 'close'])
  })
})
