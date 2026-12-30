// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { AppMessage } from '../../components/app/app-shell.types'
import { replayImagePreviews } from '../../lib/attachment-replay'
import { ReplyPerformance } from '../../lib/reply-performance'
import { useShellMessaging } from '../useShellMessaging'

const ATTACHMENT = { type: 'image' as const, mimeType: 'image/png' as const, data: 'QUJD' }
const PREVIEW = { mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }

function mountShell() {
  const turns: Array<{ text: string; attachments?: unknown; previews?: unknown; finish: () => void }> = []
  const shown: AppMessage[] = []
  const sendChatMessage = vi.fn(
    (text: string, attachments?: unknown, _source?: unknown, previews?: unknown) =>
      new Promise((resolve) => {
        turns.push({ text, attachments, previews, finish: () => resolve({ content: 'vi a imagem' }) })
      }),
  )
  const steerChatMessage = vi.fn(async () => ({ taken: true }))
  const noop = vi.fn()
  const { result } = renderHook(() =>
    useShellMessaging({
      eAPI: {
        runtime: { sendChatMessage, steerChatMessage, cancelChatMessage: async () => {} },
      } as unknown as Parameters<typeof useShellMessaging>[0]['eAPI'],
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
  return { shell: result, turns, shown, sendChatMessage, steerChatMessage }
}

describe('attachments in the shell chat', () => {
  it('sends an image-only turn with a localized prompt and stores its preview in the live message', async () => {
    const { shell, turns, shown, sendChatMessage } = mountShell()
    await act(async () => {
      void shell.current.sendMessage('', 'text', [ATTACHMENT], [PREVIEW])
    })
    expect(sendChatMessage).toHaveBeenCalledWith('O que você vê nestas imagens?', [ATTACHMENT], 'text', [PREVIEW])
    expect(turns[0]?.attachments).toEqual([ATTACHMENT])
    expect(turns[0]?.previews).toEqual([PREVIEW])
    const user = shown.find((message) => message.role === 'user')
    expect(user?.content).toBe('O que você vê nestas imagens?')
    expect(user?.attachmentPreviews).toEqual([PREVIEW])
    await act(async () => turns[0]?.finish())
  })

  it('sends a replayed history thumbnail as an image attachment and keeps its preview chip', async () => {
    const { shell, turns, shown, sendChatMessage } = mountShell()
    const stored = [{ mimeType: 'image/png' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }]
    const replay = replayImagePreviews(stored)
    await act(async () => {
      void shell.current.sendMessage('Que cor tem esta imagem?', 'text', replay.attachments, replay.previews)
    })
    expect(sendChatMessage).toHaveBeenCalledWith(
      'Que cor tem esta imagem?',
      [{ type: 'image', mimeType: 'image/jpeg', data: 'UHJldmlldw==' }],
      'text',
      replay.previews,
    )
    const user = shown.find((message) => message.role === 'user')
    expect(user?.attachmentPreviews).toEqual(stored)
    await act(async () => turns[0]?.finish())
  })

  it('asks for a summary by name when a PDF goes alone', async () => {
    const { shell, turns, sendChatMessage } = mountShell()
    const pdf = { type: 'pdf' as const, name: 'ata.pdf', path: '/tmp/ata.pdf' }
    await act(async () => {
      void shell.current.sendMessage('', 'text', [pdf], [{ pdf: 'ata.pdf' }])
    })
    expect(sendChatMessage).toHaveBeenCalledWith('Resuma o PDF "ata.pdf".', [pdf], 'text')
    await act(async () => turns[0]?.finish())
  })

  it('queues an image turn while she is answering instead of dropping the images through text-only steering', async () => {
    const { shell, turns, steerChatMessage } = mountShell()
    act(() => {
      void shell.current.sendMessage('primeira')
    })
    await act(async () => {
      await shell.current.sendMessage('olha isso', 'text', [ATTACHMENT], [PREVIEW])
    })
    expect(steerChatMessage).not.toHaveBeenCalled()
    await act(async () => turns[0]?.finish())
    expect(turns).toHaveLength(2)
    expect(turns[1]?.text).toBe('olha isso')
    expect(turns[1]?.attachments).toEqual([ATTACHMENT])
    expect(turns[1]?.previews).toEqual([PREVIEW])
    await act(async () => turns[1]?.finish())
  })

  it('resetTurn discards the old turn and frees the composer for the loaded conversation', async () => {
    const { shell, turns, shown } = mountShell()
    await act(async () => {
      void shell.current.sendMessage('pergunta da antiga')
    })
    expect(turns).toHaveLength(1)
    await act(async () => shell.current.resetTurn())
    await act(async () => turns[0]?.finish())
    expect(shown.some((message) => message.role === 'assistant')).toBe(false)
    await act(async () => {
      void shell.current.sendMessage('pergunta da nova')
    })
    expect(turns).toHaveLength(2)
    await act(async () => turns[1]?.finish())
  })
})
