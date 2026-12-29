// Barge-in VAD helpers: amplitude math and worklet message decisions. No React import.
import { rendererLog } from '../lib/renderer-logger'
import { getElectronApi } from '../lib/shell-api'

export const VAD_WORKLET_PATH = () => new URL('vad-processor.worklet.js', window.location.href).href

export function logVadSetupFailure(err: unknown, cancelled: boolean): void {
  if (cancelled && err instanceof DOMException && err.name === 'AbortError') return

  const detail = err instanceof DOMException ? `${err.name}: ${err.message}` : String(err)
  rendererLog.error('[VAD] Setup failed', { detail })
}

export function computeAmplitude(audio: Float32Array): number {
  let sum = 0
  for (let i = 0; i < audio.length; i++) sum += (audio[i] ?? 0) ** 2
  return Math.sqrt(sum / (audio.length || 1))
}

/** Each call costs the same with one piece or fifty, and a busy computer has no time for fifty. */
const MIN_SEND_GAP_MS = 10
/** One second at 16 kHz: `vad_audio.rs` refuses more in one call. */
const MAX_SAMPLES_PER_CALL = 16_000

function join(pieces: Float32Array[]): Float32Array {
  const joined = new Float32Array(pieces.reduce((total, piece) => total + piece.length, 0))
  let at = 0
  for (const piece of pieces) {
    joined.set(piece, at)
    at += piece.length
  }
  return joined
}

function sendAudio(audio: Float32Array, playing: boolean): void {
  // Use the shared getElectronApi() helper; a lone exception here would defeat the single-bridge invariant.
  const send = getElectronApi()?.runtime?.sendVadAudio
  if (!send) return
  for (let at = 0; at < audio.length; at += MAX_SAMPLES_PER_CALL) {
    const samples = audio.subarray(at, at + MAX_SAMPLES_PER_CALL)
    send({ samples, amplitude: Math.min(1, computeAmplitude(samples) * 2), playing })
  }
}

/** Pieces that arrive together after a busy frame go on together: a voice with holes is not heard as one. */
export function createVadMessageHandler(isPlaying: () => boolean = () => false): (event: MessageEvent) => void {
  let waiting: Float32Array[] = []
  let lastSentAt = Number.NEGATIVE_INFINITY
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    timer = null
    lastSentAt = performance.now()
    const audio = join(waiting)
    waiting = []
    sendAudio(audio, isPlaying())
  }

  return (event: MessageEvent) => {
    const { type, audio } = event.data as { type?: string; audio?: Float32Array }
    if (type !== 'audio' || !audio) {
      if (type) rendererLog.debug(`[VAD] Event: ${type}`)
      return
    }
    waiting.push(audio)
    if (timer) return
    const wait = lastSentAt + MIN_SEND_GAP_MS - performance.now()
    if (wait <= 0) flush()
    else timer = setTimeout(flush, wait)
  }
}
