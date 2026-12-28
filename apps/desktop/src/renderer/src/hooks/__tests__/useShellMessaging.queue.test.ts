// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AppMessage } from '../../components/app/app-shell.types'
import { ReplyPerformance } from '../../lib/reply-performance'
import { useShellMessaging } from '../useShellMessaging'

type Turn = { text: string; finish: () => void }
type Joined = { taken: boolean; crisisRegion?: string }

/** What is said during a turn: the running turn reads it, or it ends first and gives it back. */
function mountShell(readsWhatIsSaid = false) {
  const turns: Turn[] = []
  const said: string[] = []
  const unread: ((answer: Joined) => void)[] = []
  const shown: AppMessage[] = []
  const steerChatMessage = (text: string) => {
    said.push(text)
    return readsWhatIsSaid ? Promise.resolve({ taken: true }) : new Promise<Joined>((resolve) => unread.push(resolve))
  }
  const turnIsOver = () => {
    for (const giveBack of unread.splice(0)) giveBack({ taken: false })
  }
  const sendChatMessage = (text: string) =>
    new Promise((resolve) => {
      turns.push({
        text,
        finish: () => {
          turnIsOver()
          resolve({ content: `resposta a ${text}` })
        },
      })
    })
  const eAPI = { runtime: { sendChatMessage, steerChatMessage, cancelChatMessage: async () => turnIsOver() } }
  const noop = vi.fn()
  const { result } = renderHook(() =>
    useShellMessaging({
      eAPI: eAPI as unknown as Parameters<typeof useShellMessaging>[0]['eAPI'],
      messages: [],
      setMessages: (next) => {
        const messages = typeof next === 'function' ? next([...shown]) : next
        shown.splice(0, shown.length, ...messages)
      },
      setBubble: noop,
      setBubbleVisible: noop,
      setAppStatus: noop,
      addNotification: noop,
      setExpression: noop,
      scheduleExpressionReset: noop,
      reply: new ReplyPerformance({ pose: noop, relax: noop }, () => false),
    }),
  )
  return { turns, said, shell: result, userLines: () => shown.filter((m) => m.role === 'user').map((m) => m.content) }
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

  it.each(['text', 'voice'] as const)('joins the running turn by %s, shown once and never sent again', async (by) => {
    const { turns, said, shell, userLines } = mountShell(true)
    await act(async () => {
      void shell.current.sendMessage('abre o navegador')
      await (by === 'text' ? shell.current.sendMessage('o Firefox') : shell.current.holdSpeech('o Firefox'))
    })
    expect(said).toEqual(['o Firefox'])
    await act(async () => turns[0]?.finish())
    expect(turns.map((turn) => turn.text)).toEqual(['abre o navegador'])
    expect(userLines()).toEqual(['abre o navegador', 'o Firefox'])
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
