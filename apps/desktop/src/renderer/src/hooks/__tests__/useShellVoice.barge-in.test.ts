// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useShellVoice } from '../useShellVoice'

/** What the microphone hears: transcription itself needs a real audio device. */
let hear: (text: string) => void = () => {}
vi.mock('../useSpeechRecognition', () => ({
  useSpeechRecognition: ({ onTranscript }: { onTranscript: (text: string) => void }) => {
    hear = onTranscript
    return { listening: false, supported: true, start: vi.fn(), stop: vi.fn(), setPaused: vi.fn() }
  },
}))

type Params = Parameters<typeof useShellVoice>[0]

function mountVoice(wake: Params['wake']) {
  const sent: string[] = []
  const events: Record<string, (payload: object) => void> = {}
  const subscribe = (name: string) => (callback: (payload: object) => void) => {
    events[name] = callback
    return () => {}
  }
  const eAPI = {
    runtime: {
      checkSilenceCommand: async () => ({ matched: false }),
      onInterruption: subscribe('interruption'),
      onForceStopTts: subscribe('forceStop'),
    },
  }
  const params = {
    eAPI,
    wake,
    micEnabled: true,
    inputMode: 'continuous',
    appStatus: 'idle',
    ttsIsPlaying: false,
    stopSpeaking: async () => {},
    isSendingRef: { current: false },
    holdSpeech: vi.fn(),
    sendMessage: async (text: string) => void sent.push(text),
    addNotification: vi.fn(),
    setMicEnabled: vi.fn(),
  } as unknown as Params
  renderHook(() => useShellVoice(params))
  return { sent, happen: (name: string, payload: object) => events[name]?.(payload) }
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('talking over Mika', () => {
  beforeEach(() => {
    hear = () => {}
  })

  // "Fecha a calculadora" said over her voice was answered out loud by a turn with no tools, and the words
  // themselves were thrown away as already answered: nothing was closed and the history had only her line.
  it('sends the order as a message of the user', async () => {
    const { sent, happen } = mountVoice({ enabled: false, word: 'Mika', windowSeconds: 8 })
    happen('forceStop', {})
    happen('interruption', { transcript: 'fecha a calculadora', is_interruption: true, timestamp: Date.now() })
    hear('Fecha a calculadora.')
    await settle()
    expect(sent).toEqual(['Fecha a calculadora.'])
  })

  it('counts as talking to her when the wake word is on, unlike a stop that nobody said', async () => {
    const { sent, happen } = mountVoice({ enabled: true, word: 'Mika', windowSeconds: 8 })
    happen('forceStop', { reason: 'mute' })
    hear('Ela não falou comigo.')
    await settle()
    expect(sent).toEqual([])

    happen('forceStop', {})
    hear('Fecha a calculadora.')
    await settle()
    expect(sent).toEqual(['Fecha a calculadora.'])
  })
})
