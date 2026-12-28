// Player behind every "listen" button in Settings: one clip at a time, on the output the user chose. No React import.
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'
import { applyOutputDevice, getConfiguredOutputDeviceId } from './audio-playback-device'

export type PreviewAudioState = { playingId: string | null; failed: boolean }

export type PreviewPlayer = {
  play: (id: string, src: string) => Promise<void>
  stop: () => void
  /** Lets `play` make sound until the returned cleanup runs. */
  attach: () => () => void
}

export function createPreviewPlayer(show: (state: PreviewAudioState) => void): PreviewPlayer {
  const publish = (state: PreviewAudioState) => {
    show(state)
    // The samples are her voice too: without this she would hear herself on the computer.
    getElectronApi().runtime.sendPlaybackState('preview', state.playingId !== null)
  }
  let current: HTMLAudioElement | null = null
  let attached = false

  const stop = () => {
    const previous = current
    current = null
    previous?.pause()
    publish({ playingId: null, failed: false })
  }

  const play = async (id: string, src: string): Promise<void> => {
    // Speech synthesis can finish after the user left the screen, where nothing could stop it.
    if (!attached) return
    stop()
    const audio = new Audio(src)
    current = audio
    const finish = (failed: boolean, reason?: unknown) => {
      // A clip replaced or stopped by the user rejects play() too; that is not a failure.
      if (current !== audio) return
      current = null
      if (failed) rendererLog.warn('[PreviewAudio] playback failed:', reason)
      publish({ playingId: null, failed })
    }
    audio.onended = () => finish(false)
    audio.onerror = () => finish(true, audio.error?.message)
    publish({ playingId: id, failed: false })
    await applyOutputDevice(audio, getConfiguredOutputDeviceId())
    if (current !== audio) return
    try {
      await audio.play()
    } catch (error) {
      finish(true, error)
    }
  }

  const attach = () => {
    attached = true
    return () => {
      attached = false
      stop()
    }
  }

  return { play, stop, attach }
}
