// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReplyPerformance } from '../../lib/reply-performance'
import { useShellMessaging } from '../useShellMessaging'

type Turn = { text: string; finish: () => void }

function mountShell() {
  const turns: Turn[] = []
  const sendChatMessage = (text: string) =>
    new Promise((resolve) => {
      turns.push({ text, finish: () => resolve({ content: `resposta a ${text}` }) })
    })
  const eAPI = { runtime: { sendChatMessage, cancelChatMessage: async () => undefined } }
  const noop = vi.fn()
  const { result } = renderHook(() =>
    useShellMessaging({
      eAPI: eAPI as unknown as Parameters<typeof useShellMessaging>[0]['eAPI'],
      messages: [],
      setMessages: noop,
      setBubble: noop,
      setBubbleVisible: noop,
      setAppStatus: noop,
      addNotification: noop,
      setExpression: noop,
      scheduleExpressionReset: noop,
      reply: new ReplyPerformance({ pose: noop, relax: noop }, () => false),
    }),
  )
  return { turns, shell: result }
}

// The composer clears its input before sending: a message typed while she was still answering vanished.
describe('typing while Mika is still answering', () => {
  it('sends every message, in order, as each turn ends', async () => {
    const { turns, shell } = mountShell()
    act(() => {
      void shell.current.sendMessage('primeira')
      void shell.current.sendMessage('segunda')
      void shell.current.sendMessage('terceira')
    })
    expect(turns.map((turn) => turn.text)).toEqual(['primeira'])
    await act(async () => turns[0]?.finish())
    expect(turns.map((turn) => turn.text)).toEqual(['primeira', 'segunda'])
    await act(async () => turns[1]?.finish())
    expect(turns.map((turn) => turn.text)).toEqual(['primeira', 'segunda', 'terceira'])
  })

  it('answers the waiting message when the current turn is cancelled', async () => {
    const { turns, shell } = mountShell()
    act(() => {
      void shell.current.sendMessage('primeira')
      void shell.current.sendMessage('espera, era outra coisa')
    })
    await act(async () => shell.current.cancelTurn())
    expect(turns.map((turn) => turn.text)).toEqual(['primeira', 'espera, era outra coisa'])
  })
})
