// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '../../store/useUIStore'
import { ChatHistoryPanel } from '../ChatHistoryPanel'

const now = Date.now()
const sessions = [
  { id: 'main', title: 'Conversa principal', messageCount: 2, updatedAt: now },
  { id: 'guide', title: 'Guia Elden Ring', messageCount: 1, updatedAt: now - 1000 },
]

const messagesBySession: Record<string, Array<{ id: string; role: string; content: string; timestamp: number }>> = {
  main: [
    { id: 'm1', role: 'user', content: 'Me fale de Elden Ring', timestamp: now - 5000 },
    { id: 'm2', role: 'assistant', content: 'É um soulslike.', timestamp: now - 4000 },
  ],
  guide: [{ id: 'g1', role: 'assistant', content: 'A Malenia fica no Árbol Áureo.', timestamp: now - 1000 }],
  fresh: [],
}

let active = 'main'
let listSessions = [...sessions]

const createChatSession = vi.fn(async (title?: string) => {
  const fresh = { id: 'fresh', title: title ?? 'Nova conversa', messageCount: 0, updatedAt: now + 100 }
  listSessions = [fresh, ...listSessions]
  active = fresh.id
  return { session: fresh, sessions: listSessions, activeSessionId: active }
})
const switchChatSession = vi.fn(async (sessionId: string) => {
  active = sessionId
  const session = listSessions.find((item) => item.id === sessionId)
  if (!session) throw new Error('missing')
  return { session, sessions: listSessions, activeSessionId: active }
})
const renameChatSession = vi.fn(async (sessionId: string, title: string) => {
  const session = listSessions.find((item) => item.id === sessionId)
  if (!session) throw new Error('missing')
  session.title = title
  return { session, sessions: listSessions, activeSessionId: active }
})
const deleteChatSession = vi.fn(async (sessionId: string) => {
  listSessions = listSessions.filter((item) => item.id !== sessionId)
  if (active === sessionId) active = listSessions[0]?.id ?? ''
  return { sessions: listSessions, activeSessionId: active }
})

beforeEach(() => {
  active = 'main'
  listSessions = sessions.map((session) => ({ ...session }))
  createChatSession.mockClear()
  switchChatSession.mockClear()
  renameChatSession.mockClear()
  deleteChatSession.mockClear()
  ;(window as unknown as { electronAPI: unknown }).electronAPI = {
    runtime: {
      getChatHistory: async () => ({ messages: messagesBySession[active] ?? [] }),
      listChatSessions: async () => ({ sessions: listSessions, activeSessionId: active }),
      createChatSession,
      switchChatSession,
      renameChatSession,
      deleteChatSession,
      getUiPrefs: async () => ({ locale: 'pt-BR' }),
      onConfigChanged: () => () => {},
    },
  }
})

afterEach(() => {
  cleanup()
  useUIStore.setState({ historySearchSeed: null, showHistory: false })
  vi.restoreAllMocks()
})

async function renderPanel(onSessionChanged = vi.fn(), onCancelTurn?: () => Promise<void>) {
  render(
    <ChatHistoryPanel
      messages={[]}
      onClose={() => {}}
      onClear={async () => true}
      onCancelTurn={onCancelTurn}
      onSessionChanged={onSessionChanged}
    />,
  )
  await screen.findByText('Conversa principal')
  return onSessionChanged
}

describe('ChatHistoryPanel named conversations', () => {
  it('lists persisted conversations and switches the visible history without mixing them', async () => {
    const onSessionChanged = await renderPanel()
    expect(screen.getByText('Guia Elden Ring')).toBeTruthy()
    const activeItem = screen
      .getAllByTestId('chat-session-item')
      .find((item) => item.getAttribute('data-active') === 'true') as HTMLElement
    expect(activeItem.getAttribute('data-session-id')).toBe('main')

    fireEvent.click(screen.getByRole('button', { name: 'Guia Elden Ring' }))
    await vi.waitFor(() => expect(switchChatSession).toHaveBeenCalledWith('guide'))
    expect(await screen.findByText('A Malenia fica no Árbol Áureo.')).toBeTruthy()
    expect(screen.queryByText('É um soulslike.')).toBeNull()
    expect(onSessionChanged).toHaveBeenCalledWith(messagesBySession.guide)
  })

  it('creates a fresh empty conversation with a localized default name', async () => {
    await renderPanel()
    fireEvent.click(screen.getByTestId('chat-session-new'))
    await vi.waitFor(() => expect(createChatSession).toHaveBeenCalledWith('Nova conversa'))
    await vi.waitFor(() =>
      expect(screen.getAllByTestId('chat-session-item')[0]?.getAttribute('data-session-id')).toBe('fresh'),
    )
    expect(screen.queryByText('É um soulslike.')).toBeNull()
  })

  it('renames inline through the backend and keeps the new title in the list', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Renomear conversa — Guia Elden Ring' }))
    const input = screen.getByRole('textbox', { name: 'Nome da conversa' }) as HTMLInputElement
    fireEvent.change(input, { target: { value: '  Malenia  ' } })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar nome' }))
    await vi.waitFor(() => expect(renameChatSession).toHaveBeenCalledWith('guide', 'Malenia'))
    expect(await screen.findByText('Malenia')).toBeTruthy()
  })

  it('deletes a conversation only after inline confirmation, and hides delete when it is the last one', async () => {
    await renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Apagar conversa — Guia Elden Ring' }))
    expect(deleteChatSession).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await vi.waitFor(() => expect(deleteChatSession).toHaveBeenCalledWith('guide'))
    await vi.waitFor(() => expect(screen.getAllByTestId('chat-session-item')).toHaveLength(1))
    expect(screen.queryByRole('button', { name: /Apagar conversa/ })).toBeNull()
  })

  it('switches to the session carried by a recall seed before highlighting the target message', async () => {
    render(<ChatHistoryPanel messages={[]} onClose={() => {}} onClear={async () => true} />)
    await screen.findByText('Conversa principal')
    useUIStore.getState().openHistoryAt('Malenia', 'g1', 'guide')
    await vi.waitFor(() => expect(switchChatSession).toHaveBeenCalledWith('guide'))
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement
    await vi.waitFor(() => expect(input.value).toBe('Malenia'))
    await vi.waitFor(() => {
      const target = document.querySelector<HTMLElement>('[data-message-id="g1"]')
      expect(target?.getAttribute('data-recall-target')).toBe('true')
      expect(target?.textContent).toContain('A Malenia fica no Árbol Áureo.')
    })
    expect(screen.queryByText('É um soulslike.')).toBeNull()
    expect(useUIStore.getState().historySearchSeed).toBeNull()
  })

  it('reports a backend failure instead of pretending the switch happened', async () => {
    switchChatSession.mockRejectedValueOnce(new Error('ipc down'))
    await renderPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Guia Elden Ring' }))
    await vi.waitFor(() =>
      expect(useUIStore.getState().notifications.some((n) => n.message.includes('atualizar as conversas'))).toBe(true),
    )
    expect(screen.getByText('É um soulslike.')).toBeTruthy()
  })

  it('cancels the in-flight turn before switching conversations', async () => {
    const onCancelTurn = vi.fn(async () => {})
    await renderPanel(vi.fn(), onCancelTurn)
    fireEvent.click(screen.getByRole('button', { name: 'Guia Elden Ring' }))
    await vi.waitFor(() => expect(switchChatSession).toHaveBeenCalledWith('guide'))
    expect(onCancelTurn).toHaveBeenCalledTimes(1)
    expect(onCancelTurn.mock.invocationCallOrder[0]).toBeLessThan(
      switchChatSession.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    )
  })

  it('cancels the in-flight turn before creating a fresh conversation', async () => {
    const onCancelTurn = vi.fn(async () => {})
    await renderPanel(vi.fn(), onCancelTurn)
    fireEvent.click(screen.getByTestId('chat-session-new'))
    await vi.waitFor(() => expect(createChatSession).toHaveBeenCalled())
    expect(onCancelTurn).toHaveBeenCalledTimes(1)
    expect(onCancelTurn.mock.invocationCallOrder[0]).toBeLessThan(
      createChatSession.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    )
  })

  it('cancels the in-flight turn before deleting a conversation', async () => {
    const onCancelTurn = vi.fn(async () => {})
    await renderPanel(vi.fn(), onCancelTurn)
    fireEvent.click(screen.getByRole('button', { name: 'Apagar conversa — Guia Elden Ring' }))
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await vi.waitFor(() => expect(deleteChatSession).toHaveBeenCalledWith('guide'))
    expect(onCancelTurn).toHaveBeenCalledTimes(1)
    expect(onCancelTurn.mock.invocationCallOrder[0]).toBeLessThan(
      deleteChatSession.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY,
    )
  })
})
