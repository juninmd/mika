import { t } from '@mika/sdk/i18n'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useChatStore } from '../../store/useChatStore'
import { useUIStore } from '../../store/useUIStore'

const clearChatHistory = vi.fn()

vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { clearChatHistory } }),
}))

const { runClearAction } = await import('../neural-wheel-actions')

const lastNotification = () => useUIStore.getState().notifications.at(-1)

describe('runClearAction', () => {
  beforeEach(() => {
    clearChatHistory.mockReset()
    useUIStore.setState({ notifications: [] })
    useChatStore.getState().setMessages([{ role: 'user', content: 'histórico' } as never])
  })

  it('clears the UI and reports success only after the backend confirms', async () => {
    clearChatHistory.mockResolvedValue({ success: true })

    await runClearAction()

    expect(useChatStore.getState().messages).toEqual([])
    expect(lastNotification()?.kind).toBe('success')
  })

  it('keeps the chat and warns when the backend refuses the clear', async () => {
    clearChatHistory.mockResolvedValue({ success: false })

    await runClearAction()

    expect(useChatStore.getState().messages).toHaveLength(1)
    expect(lastNotification()?.kind).toBe('warning')
    expect(lastNotification()?.message).toBe(t('shell.neuralWheel.clear.failed'))
  })

  it('keeps the chat and warns when the backend call rejects, without an unhandled rejection', async () => {
    clearChatHistory.mockRejectedValue(new Error('ipc down'))

    await expect(runClearAction()).resolves.toBeUndefined()

    expect(useChatStore.getState().messages).toHaveLength(1)
    expect(lastNotification()?.kind).toBe('warning')
  })

  it('awaits the injected onClearChat and warns when it reports failure (the path the app uses)', async () => {
    const onClearChat = vi.fn().mockResolvedValue(false)

    await runClearAction(onClearChat)

    expect(onClearChat).toHaveBeenCalledTimes(1)
    expect(lastNotification()?.kind).toBe('warning')
    expect(lastNotification()?.message).toBe(t('shell.neuralWheel.clear.failed'))
  })

  it('reports success once the injected onClearChat resolves true', async () => {
    await runClearAction(vi.fn().mockResolvedValue(true))

    expect(lastNotification()?.kind).toBe('success')
  })
})
