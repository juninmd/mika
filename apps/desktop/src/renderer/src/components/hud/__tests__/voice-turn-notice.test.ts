import { describe, expect, it } from 'vitest'
import {
  EXPLICIT_STOP_SUPPRESS_MS,
  fallbackSignature,
  parseInterruption,
  parseTtsFallback,
  shouldShowInterruption,
} from '../voice-turn'

describe('voice turn notices', () => {
  it('parses a TTS fallback payload and trims provider names and reason', () => {
    expect(
      parseTtsFallback({
        requestedProvider: ' elevenlabs ',
        actualProvider: ' supertonic ',
        reason: ' Missing credentials for selected provider ',
        at: 1234,
      }),
    ).toEqual({
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: 'Missing credentials for selected provider',
      at: 1234,
    })
  })

  it('rejects a fallback without both providers and keeps an empty reason null', () => {
    expect(parseTtsFallback({ requestedProvider: 'elevenlabs' })).toBeNull()
    expect(parseTtsFallback(null)).toBeNull()
    expect(parseTtsFallback({ requestedProvider: 'elevenlabs', actualProvider: 'supertonic', reason: '  ' })).toEqual({
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: null,
      at: expect.any(Number),
    })
  })

  it('parses only a real interruption with a transcript, never a silence endpoint', () => {
    expect(
      parseInterruption({ transcript: ' Espera, eu quero perguntar... ', is_interruption: true, timestamp: 7 }),
    ).toEqual({
      transcript: 'Espera, eu quero perguntar...',
      at: 7,
    })
    expect(parseInterruption({ transcript: '', is_silence_endpoint: true })).toBeNull()
    expect(parseInterruption({ transcript: 'oi', is_interruption: false })).toBeNull()
  })

  it('suppresses a barge-in notice right after an explicit stop reason and lets a later one through', () => {
    expect(shouldShowInterruption(0, 10_000)).toBe(true)
    expect(shouldShowInterruption(10_000, 10_000 + EXPLICIT_STOP_SUPPRESS_MS)).toBe(false)
    expect(shouldShowInterruption(10_000, 10_000 + EXPLICIT_STOP_SUPPRESS_MS + 1)).toBe(true)
  })

  it('identifies fallback notices by provider pair and reason', () => {
    const a = { requestedProvider: 'elevenlabs', actualProvider: 'supertonic', reason: 'x', at: 1 }
    expect(fallbackSignature(a)).toBe(fallbackSignature({ ...a, at: 999 }))
    expect(fallbackSignature(a)).not.toBe(fallbackSignature({ ...a, reason: 'y' }))
  })
})
