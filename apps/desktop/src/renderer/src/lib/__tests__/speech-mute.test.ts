import { describe, expect, it } from 'vitest'
import { formatSpeechMuteCountdown, speechMuteRemainingMs, speechMuteUntilFromEvent } from '../speech-mute'

describe('speech mute countdown', () => {
  it('formata os 15 minutos e conta regressiva em mm:ss', () => {
    expect(formatSpeechMuteCountdown(15 * 60_000)).toBe('15:00')
    expect(formatSpeechMuteCountdown((14 * 60 + 32) * 1000)).toBe('14:32')
    expect(formatSpeechMuteCountdown(20_000)).toBe('00:20')
  })

  it('termina em 00:00 sem valor negativo', () => {
    expect(formatSpeechMuteCountdown(0)).toBe('00:00')
    expect(formatSpeechMuteCountdown(-500)).toBe('00:00')
  })

  it('o prazo vence sozinho e nunca mostra tempo negativo', () => {
    expect(speechMuteRemainingMs(10_000, 9_000)).toBe(1_000)
    expect(speechMuteRemainingMs(10_000, 10_000)).toBe(0)
    expect(speechMuteRemainingMs(10_000, 12_000)).toBe(0)
  })

  it('aplica o evento e ignora prazo já vencido', () => {
    expect(speechMuteUntilFromEvent({ muted: true, untilMs: 10_000 }, 5_000)).toBe(10_000)
    expect(speechMuteUntilFromEvent({ muted: true, untilMs: 4_000 }, 5_000)).toBe(0)
    expect(speechMuteUntilFromEvent({ muted: false, untilMs: 10_000 }, 5_000)).toBe(0)
    expect(speechMuteUntilFromEvent({ muted: true }, 5_000)).toBe(0)
  })
})
