import { useCallback, useEffect, useRef, useState } from 'react'
import { getUserMediaWithFallback } from '../lib/mic-analyser'
import { type MicClip, recordMicClip } from '../lib/mic-clip'
import { createGenerationGuard, openMicIfCurrent } from '../lib/mic-stream'
import { rendererLog } from '../lib/renderer-logger'
import { usePreviewAudio } from './usePreviewAudio'
import { recorderOptions } from './useSpeechRecognition.media'

const MAX_CLIP_MS = 5_000

/** "Gravar e ouvir": a few seconds from the chosen mic, played back on the chosen output. */
export function useMicPlayback(deviceId: string) {
  const preview = usePreviewAudio()
  const [recording, setRecording] = useState(false)
  const [micFailed, setMicFailed] = useState(false)
  const [guard] = useState(createGenerationGuard)
  const clip = useRef<MicClip | null>(null)
  const url = useRef<string | null>(null)

  const release = useCallback(() => {
    guard.invalidate()
    clip.current?.stop()
    if (url.current) URL.revokeObjectURL(url.current)
    url.current = null
  }, [guard])
  useEffect(() => release, [release])

  const record = async () => {
    preview.stop()
    release()
    const token = guard.begin()
    setMicFailed(false)
    setRecording(true)
    try {
      const stream = await openMicIfCurrent(
        () => getUserMediaWithFallback(deviceId),
        () => guard.isCurrent(token),
      )
      if (!stream) return
      clip.current = recordMicClip(stream, MAX_CLIP_MS, recorderOptions())
      const sound = await clip.current.done
      if (!guard.isCurrent(token)) return
      url.current = URL.createObjectURL(sound)
      void preview.play('mic', url.current)
    } catch (error) {
      if (!guard.isCurrent(token)) return
      rendererLog.warn('[AudioDevices] mic recording failed:', error)
      setMicFailed(true)
    } finally {
      if (guard.isCurrent(token)) setRecording(false)
    }
  }

  const toggle = () => {
    if (recording) clip.current?.stop()
    else if (preview.playingId) preview.stop()
    else void record()
  }

  const phase: 'idle' | 'recording' | 'playing' = recording ? 'recording' : preview.playingId ? 'playing' : 'idle'
  return { phase, micFailed, playbackFailed: preview.failed, toggle }
}
