import { stopStream } from './mic-stream'

export type MicClip = { done: Promise<Blob>; stop: () => void }

/** Records `stream` in memory until `stop()` or `maxMs`, then closes the mic. Nothing is saved or sent. */
export function recordMicClip(stream: MediaStream, maxMs: number, options?: MediaRecorderOptions): MicClip {
  let recorder: MediaRecorder
  try {
    recorder = new MediaRecorder(stream, options)
  } catch (error) {
    stopStream(stream)
    throw error
  }
  const chunks: Blob[] = []
  const stop = () => {
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const timer = setTimeout(stop, maxMs)
  const done = new Promise<Blob>((resolve, reject) => {
    const settle = (finish: () => void) => {
      clearTimeout(timer)
      stopStream(stream)
      finish()
    }
    recorder.ondataavailable = (event) => chunks.push(event.data)
    recorder.onerror = () => settle(() => reject(new Error('mic recording failed')))
    recorder.onstop = () => {
      const clip = new Blob(chunks, { type: recorder.mimeType })
      settle(() => (clip.size > 0 ? resolve(clip) : reject(new Error('mic recording is empty'))))
    }
  })
  recorder.start()
  return { done, stop }
}
