export type SpeechMuteEventPayload = { muted: boolean; untilMs?: number }

/** Prazo do silêncio vindo do evento/health; `0` quando já venceu ou veio desligado. */
export function speechMuteUntilFromEvent(payload: SpeechMuteEventPayload, nowMs: number): number {
  if (!payload.muted) return 0
  const untilMs = payload.untilMs ?? 0
  return untilMs > nowMs ? untilMs : 0
}

export function speechMuteRemainingMs(untilMs: number, nowMs: number): number {
  return untilMs > nowMs ? untilMs - nowMs : 0
}

export function formatSpeechMuteCountdown(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}
