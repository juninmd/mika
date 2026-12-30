/** Why the voice changed and what Mika heard on a barge-in, ready for the HUD. */
export type VoiceFallbackNotice = {
  requestedProvider: string
  actualProvider: string
  reason: string | null
  at: number
}

export type VoiceInterruptionNotice = {
  transcript: string
  at: number
}

/** A stop-triggered silence right before this window is `user`/`mute`, not barge-in. */
export const EXPLICIT_STOP_SUPPRESS_MS = 2_000

export function fallbackSignature(notice: VoiceFallbackNotice): string {
  return [notice.requestedProvider, notice.actualProvider, notice.reason ?? ''].join('\u0000')
}

/** `EventKey::TtsFallback` (`voice/tts/dispatch.rs`); malformed payloads are ignored, not guessed. */
export function parseTtsFallback(raw: unknown): VoiceFallbackNotice | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  const requestedProvider = typeof record.requestedProvider === 'string' ? record.requestedProvider.trim() : ''
  const actualProvider = typeof record.actualProvider === 'string' ? record.actualProvider.trim() : ''
  if (!requestedProvider || !actualProvider) return null
  const reason = typeof record.reason === 'string' && record.reason.trim() ? record.reason.trim() : null
  const at = typeof record.at === 'number' && Number.isFinite(record.at) ? record.at : Date.now()
  return { requestedProvider, actualProvider, reason, at }
}

/**
 * `EventKey::Interruption` (`voice/vad_audio.rs`): only a real barge-in carries what the user said.
 * Silence endpoint events have an empty transcript and must not render "Interrompida:".
 */
export function parseInterruption(raw: unknown): VoiceInterruptionNotice | null {
  if (!raw || typeof raw !== 'object') return null
  const record = raw as Record<string, unknown>
  if (record.is_interruption === false) return null
  const transcript = typeof record.transcript === 'string' ? record.transcript.trim() : ''
  if (!transcript) return null
  const at = typeof record.timestamp === 'number' && Number.isFinite(record.timestamp) ? record.timestamp : Date.now()
  return { transcript, at }
}

/** A barge-in is not a stop button: an explicit `user`/`mute` stop suppresses the notice nearby. */
export function shouldShowInterruption(lastExplicitStopAt: number, now: number): boolean {
  if (lastExplicitStopAt <= 0) return true
  return now - lastExplicitStopAt > EXPLICIT_STOP_SUPPRESS_MS
}
