// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useChatStore } from '../../store/useChatStore'
import { useMikaEvents } from '../useMikaEvents'
import { useReplyPerformance } from '../useReplyPerformance'

type Handler = (payload: unknown) => void
const handlers: Record<string, Handler> = {}
const runtime = new Proxy({} as Record<string, unknown>, {
  get: (_, name: string) => {
    if (name === 'getSettingsConfig') return async () => ({ config: { voice: { ttsEnabled: false } } })
    return (handler: Handler) => {
      handlers[name] = handler
      return () => {}
    }
  },
})
vi.mock('../../lib/shell-api', () => ({ getElectronApi: () => ({ runtime, shell: {} }) }))

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

function shell(poses: string[]) {
  const setFace = () => {}
  const poseCue = (expression: string) => void poses.push(expression)
  const enqueueTTS = () => {}
  return renderHook(() => {
    const stage = useReplyPerformance({ setFace, poseCue, voicePlaying: false })
    useMikaEvents({ enqueueTTS, ...stage })
  })
}

// A turn ends with `chat:thinking-stop` alone: nothing cleared the text, so from the second reply on the
// bubble showed every reply glued together and the avatar never moved again.
it('every reply brings its own text and its own pose, not only the first after launch', async () => {
  const poses: string[] = []
  shell(poses)
  await act(async () => {})
  for (const text of ['<|WAVE|> Oi!', '<|LAUGH|> Boa essa!']) {
    act(() => {
      handlers.onChatThinkingStart({ userContent: 'x', origin: 'turn' })
      handlers.onChatStreamChunk({ text, origin: 'turn' })
      vi.advanceTimersByTime(100)
      handlers.onChatThinkingStop({})
    })
  }
  expect(poses).toEqual(['wave', 'laugh'])
  expect(useChatStore.getState().bubbleText).toBe('Boa essa!')
})
