import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const store = new Map<string, string>()
vi.mock('../../lib/safe-local-storage', () => ({ readLocalStorage: (key: string) => store.get(key) ?? null }))
vi.mock('../../lib/renderer-logger', () => ({ rendererLog: { warn: vi.fn() } }))
const sendPlaybackState = vi.hoisted(() => vi.fn())
vi.mock('../../lib/shell-api', () => ({ getElectronApi: () => ({ runtime: { sendPlaybackState } }) }))

import { AUDIO_OUTPUT_DEVICE_KEY } from '../../lib/audio-storage-keys'
import { createPreviewPlayer, type PreviewAudioState } from '../preview-audio'

class FakeAudio {
  static made: FakeAudio[] = []
  static playResult: () => Promise<void> = async () => {}
  calls: string[] = []
  error = null
  onended: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(readonly src: string) {
    FakeAudio.made.push(this)
  }
  async setSinkId(id: string) {
    this.calls.push(`sink:${id}`)
  }
  play() {
    this.calls.push('play')
    return FakeAudio.playResult()
  }
  pause() {
    this.calls.push('pause')
  }
}

function setup() {
  const states: PreviewAudioState[] = []
  const player = createPreviewPlayer((state) => states.push(state))
  const detach = player.attach()
  return { player, detach, states, last: () => states.at(-1) }
}

beforeEach(() => {
  store.clear()
  FakeAudio.made = []
  FakeAudio.playResult = async () => {}
  vi.stubGlobal('Audio', FakeAudio)
})
afterEach(() => vi.unstubAllGlobals())

describe('createPreviewPlayer', () => {
  // Regression: previews ignored the headset picked in Audio devices and came out of the system default.
  it('routes to the chosen output before the first sound', async () => {
    store.set(AUDIO_OUTPUT_DEVICE_KEY, 'headset')
    await setup().player.play('a', 'a.mp3')
    expect(FakeAudio.made[0].calls).toEqual(['sink:headset', 'play'])
  })

  it('tells the recorder of the computer when her sample starts and ends', async () => {
    await setup().player.play('a', 'a.mp3')
    expect(sendPlaybackState).toHaveBeenLastCalledWith('preview', true)
    FakeAudio.made[0].onended?.()
    expect(sendPlaybackState).toHaveBeenLastCalledWith('preview', false)
  })

  // Regression: a blocked or missing sample just flipped the button back, with no reason on screen.
  it.each([
    ['play() rejects', async () => Promise.reject(new Error('NotSupportedError')), false],
    ['the media fails to load', async () => {}, true],
  ])('reports failure when %s', async (_name, playResult, loadError) => {
    FakeAudio.playResult = playResult
    const { player, last } = setup()
    await player.play('a', 'a.mp3')
    if (loadError) FakeAudio.made[0].onerror?.()
    expect(last()).toEqual({ playingId: null, failed: true })
  })

  it('returns to idle when the clip ends', async () => {
    const { player, last } = setup()
    await player.play('a', 'a.mp3')
    expect(last()).toEqual({ playingId: 'a', failed: false })
    FakeAudio.made[0].onended?.()
    expect(last()).toEqual({ playingId: null, failed: false })
  })

  it('a clip interrupted by another one is silenced and is not a failure', async () => {
    let interrupt: (error: Error) => void = () => {}
    FakeAudio.playResult = () => new Promise((_, reject) => (interrupt = reject))
    const { player, last } = setup()
    const first = player.play('a', 'a.mp3')
    await vi.waitFor(() => expect(FakeAudio.made[0].calls).toContain('play'))
    FakeAudio.playResult = async () => {}
    await player.play('b', 'b.mp3')
    interrupt(new Error('AbortError'))
    await first
    expect(FakeAudio.made[0].calls).toContain('pause')
    expect(last()).toEqual({ playingId: 'b', failed: false })
  })

  // Regression: leaving the tab during synthesis let the voice start with no screen left to stop it.
  it('a clip that arrives after the screen is gone stays silent', async () => {
    const { player, detach } = setup()
    detach()
    await player.play('a', 'a.mp3')
    expect(FakeAudio.made).toEqual([])
  })

  it('stopping while the output is still being applied never starts the sound', async () => {
    const { player, last } = setup()
    const pending = player.play('a', 'a.mp3')
    player.stop()
    await pending
    expect(FakeAudio.made[0].calls).not.toContain('play')
    expect(last()).toEqual({ playingId: null, failed: false })
  })
})
