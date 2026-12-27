// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ReplyPerformance } from '../../lib/reply-performance'
import { useShellMessaging } from '../useShellMessaging'

function mountShell(toolResult: unknown) {
  const sendChatMessage = vi.fn(async () => ({ content: 'resposta' }))
  const executeTool = vi.fn(async () => toolResult)
  const addNotification = vi.fn()
  const noop = vi.fn()
  const { result } = renderHook(() =>
    useShellMessaging({
      eAPI: { runtime: { sendChatMessage, executeTool } } as unknown as Parameters<typeof useShellMessaging>[0]['eAPI'],
      messages: [],
      setMessages: noop,
      setBubble: noop,
      setBubbleVisible: noop,
      setAppStatus: noop,
      addNotification,
      setExpression: noop,
      scheduleExpressionReset: noop,
      reply: new ReplyPerformance({ pose: noop, relax: noop }, () => false),
    }),
  )
  return { shell: result, sendChatMessage, executeTool, addNotification }
}

describe('quick commands in the chat', () => {
  it('schedules the reminder and confirms it without a model turn', async () => {
    const dueAt = Date.now() + 600_000
    const { shell, sendChatMessage, executeTool, addNotification } = mountShell({
      success: true,
      data: { dueAt, subject: 'tirar a pizza' },
    })
    await act(async () => shell.current.sendMessage('me lembra em 10 minutos de tirar a pizza'))
    expect(executeTool).toHaveBeenCalledWith('reminder', {
      action: 'schedule',
      subject: 'tirar a pizza',
      amount: 10,
      unit: 'minutes',
    })
    expect(sendChatMessage).not.toHaveBeenCalled()
    expect(addNotification.mock.calls[0]?.[1]).toContain('tirar a pizza')
  })

  // PC control is off by default: the order must not disappear, she explains what is missing.
  it('hands the order to Mika when the tool refuses it', async () => {
    const { shell, sendChatMessage } = mountShell({ success: false, errorCode: 'disabled' })
    await act(async () => shell.current.sendMessage('aumenta o volume'))
    expect(sendChatMessage).toHaveBeenCalledOnce()
  })

  it('runs the order right away while she is still answering, and never queues it as a message', async () => {
    const { shell, sendChatMessage, executeTool } = mountShell({ success: true })
    let finishTurn = () => {}
    sendChatMessage.mockImplementationOnce(
      () => new Promise((resolve) => (finishTurn = () => resolve({ content: 'resposta' }))),
    )
    act(() => void shell.current.sendMessage('me conta uma história'))
    await act(async () => shell.current.sendMessage('aumenta o volume'))
    expect(executeTool).toHaveBeenCalledOnce()
    await act(async () => finishTurn())
    expect(sendChatMessage).toHaveBeenCalledOnce()
  })
})
