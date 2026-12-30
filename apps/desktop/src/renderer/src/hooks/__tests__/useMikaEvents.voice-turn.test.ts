// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '../../store/useUIStore'
import { useVoiceTurnStore } from '../../store/useVoiceTurnStore'
import { useMikaEvents } from '../useMikaEvents'
import { useReplyPerformance } from '../useReplyPerformance'

type Handler = (payload: unknown) => void
const handlers: Record<string, Handler> = {}
const unsubscribed: Record<string, number> = {}

const runtime = new Proxy({} as Record<string, unknown>, {
  get: (_, name: string) => {
    if (name === 'getSettingsConfig') return async () => ({ config: { voice: { ttsEnabled: false } } })
    return (handler: Handler) => {
      handlers[name] = handler
      return () => {
        unsubscribed[name] = (unsubscribed[name] ?? 0) + 1
      }
    }
  },
})
vi.mock('../../lib/shell-api', () => ({ getElectronApi: () => ({ runtime, shell: {} }) }))

function shell() {
  return renderHook(() => {
    const stage = useReplyPerformance({ setFace: () => {}, poseCue: () => {}, voicePlaying: false })
    useMikaEvents({ enqueueTTS: () => {}, ...stage })
  })
}

const notifications = () => useUIStore.getState().notifications

beforeAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
beforeEach(() => {
  useUIStore.setState({ notifications: [] })
  useVoiceTurnStore.getState().reset()
  for (const key of Object.keys(unsubscribed)) delete unsubscribed[key]
})
afterEach(() => vi.clearAllMocks())

describe('useMikaEvents voice turn transparency', () => {
  it('announces a TTS fallback once with providers and reason and keeps the persistent notice', () => {
    shell()
    const payload = {
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: 'Missing credentials for selected provider',
      at: 1,
    }
    act(() => {
      handlers.onTtsFallback?.(payload)
      handlers.onTtsFallback?.(payload)
    })
    expect(useVoiceTurnStore.getState().fallback).toMatchObject({
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: 'Missing credentials for selected provider',
    })
    expect(notifications()).toHaveLength(1)
    expect(notifications()[0]).toMatchObject({
      kind: 'warning',
      title: 'Voz alternativa',
      message: 'elevenlabs falhou; usando supertonic: Missing credentials for selected provider',
    })
  })

  it('shows what the user said on barge-in and ignores silence endpoint events', () => {
    shell()
    act(() => {
      handlers.onInterruption?.({ transcript: '', is_silence_endpoint: true })
      handlers.onInterruption?.({ transcript: 'oi', is_interruption: false })
    })
    expect(useVoiceTurnStore.getState().interruption).toBeNull()

    act(() =>
      handlers.onInterruption?.({
        transcript: 'Espera, eu quero perguntar...',
        is_interruption: true,
        timestamp: 42,
      }),
    )
    expect(useVoiceTurnStore.getState().interruption).toMatchObject({ transcript: 'Espera, eu quero perguntar...' })
    expect(notifications()).toHaveLength(1)
    expect(notifications()[0]).toMatchObject({
      kind: 'info',
      title: 'Fala interrompida',
      message: 'Interrompida: Espera, eu quero perguntar...',
    })
  })

  it('does not call a stop button or mute a barge-in, and unsubscribes on unmount', () => {
    const { unmount } = shell()
    for (const reason of ['user', 'mute']) {
      act(() => {
        handlers.onForceStopTts?.({ reason })
        handlers.onInterruption?.({ transcript: 'não foi barge-in', is_interruption: true, timestamp: 1 })
      })
      expect(useVoiceTurnStore.getState().interruption).toBeNull()
    }

    act(() => {
      handlers.onForceStopTts?.({})
      handlers.onInterruption?.({ transcript: 'agora sim', is_interruption: true, timestamp: 2 })
    })
    expect(useVoiceTurnStore.getState().interruption).toMatchObject({ transcript: 'agora sim' })

    const beforeUnmount = { tts: unsubscribed.onTtsFallback ?? 0, interruption: unsubscribed.onInterruption ?? 0 }
    unmount()
    expect(unsubscribed.onTtsFallback).toBeGreaterThan(beforeUnmount.tts)
    expect(unsubscribed.onInterruption).toBeGreaterThan(beforeUnmount.interruption)
  })
})
