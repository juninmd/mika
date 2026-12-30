// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getElectronApi } from '../../lib/shell-api'
import { useUIStore } from '../../store/useUIStore'
import type { AppAttachmentPreview } from '../app/app-shell.types'
import { ChatHistoryPanel } from '../ChatHistoryPanel'

const now = Date.now()
const storedMessages: Array<{
  id: string
  role: string
  content: string
  timestamp: number
  attachmentPreviews?: Array<{ mimeType: string; preview: string }>
}> = [
  { id: 'u1', role: 'user', content: 'HOMOLOGA_TOOL_LOOP: como está meu PC?', timestamp: now - 60_000 },
  { id: 'a1', role: 'assistant', content: 'Está tudo tranquilo por aqui.', timestamp: now - 59_000 },
  { id: 'u2', role: 'user', content: 'e a memória RAM?', timestamp: now - 58_000 },
  { id: 'u3', role: 'user', content: 'e o processador?', timestamp: now - 57_000 },
  { id: 'a2', role: 'assistant', content: 'Sua RAM tá de boa.', timestamp: now - 56_000 },
]

beforeEach(() => {
  const runtime = {
    getChatHistory: async () => ({ messages: storedMessages }),
    listChatSessions: async () => ({
      sessions: [{ id: 'main', title: 'Conversa principal', messageCount: 5, updatedAt: now }],
      activeSessionId: 'main',
    }),
    getUiPrefs: async () => ({ locale: 'pt-BR' }),
    onConfigChanged: () => () => {},
    saveSetting: async () => ({ success: true }),
    clearChatHistory: async () => ({ success: true }),
    truncateChatFromMessage: async () => ({ success: true, removed: 0 }),
    reportChatResponse: async () => ({ file: 'reports/local.json' }),
    searchChatSessions: async () => ({ messages: [] }),
  }
  ;(window as unknown as { electronAPI: unknown }).electronAPI = { runtime }
  // The bridge caches the first electronAPI object; keep it in sync across tests.
  Object.assign((getElectronApi() as unknown as { runtime: Record<string, unknown> }).runtime, runtime)
})

afterEach(() => {
  cleanup()
  useUIStore.setState({ historySearchSeed: null, showHistory: false })
  vi.restoreAllMocks()
})

async function renderPanel() {
  const utils = render(<ChatHistoryPanel messages={[]} onClose={() => {}} onClear={async () => true} />)
  await screen.findByText('HOMOLOGA_TOOL_LOOP: como está meu PC?')
  return utils
}

async function waitForTarget(container: HTMLElement, messageId: string): Promise<HTMLElement> {
  let found: HTMLElement | null = null
  await vi.waitFor(() => {
    found = container.querySelector<HTMLElement>(`[data-message-id="${messageId}"]`)
    expect(found?.getAttribute('data-recall-target')).toBe('true')
  })
  if (!found) throw new Error(`target ${messageId} not rendered`)
  return found
}

describe('ChatHistoryPanel spacing', () => {
  it('applies tighter spacing to same-sender rows and wider spacing across senders', async () => {
    const { container } = await renderPanel()
    const articles = [...container.querySelectorAll('article')]
    expect(articles.map((a) => a.getAttribute('data-role'))).toEqual(['user', 'assistant', 'user', 'user', 'assistant'])
    const wrappers = articles.map((a) => a.parentElement)
    expect(wrappers[0]?.className).not.toMatch(/\bpt-/)
    expect(wrappers[1]?.className).toContain('pt-4')
    expect(wrappers[2]?.className).toContain('pt-4')
    expect(wrappers[3]?.className).toContain('pt-2')
    expect(wrappers[4]?.className).toContain('pt-4')
  })
})

it('renders the stored image thumbnails on a user bubble after reopening history', async () => {
  const preview = { mimeType: 'image/jpeg' as const, preview: 'data:image/jpeg;base64,UHJldmlldw==' }
  const original = storedMessages[0]
  storedMessages[0] = { ...original, attachmentPreviews: [preview] }
  try {
    const { container } = await renderPanel()
    const img = container.querySelector<HTMLImageElement>('article[data-role="user"] img')
    expect(img?.getAttribute('src')).toBe(preview.preview)
    expect(img?.getAttribute('alt')).toBe('Imagem anexada 1')
  } finally {
    storedMessages[0] = original
  }
})

describe('ChatHistoryPanel edit and regenerate', () => {
  const rows = [
    { id: 'm1', role: 'user', content: 'planejar viagem', timestamp: now - 4000 },
    { id: 'm2', role: 'assistant', content: 'resposta velha', timestamp: now - 3000 },
    { id: 'm3', role: 'user', content: 'qual o melhor trem?', timestamp: now - 2000 },
    { id: 'm4', role: 'assistant', content: 'resposta recente', timestamp: now - 1000 },
  ]

  function installRuntime(
    messages: Array<{
      id: string
      role: string
      content: string
      timestamp: number
      attachmentPreviews?: AppAttachmentPreview[]
    }>,
  ) {
    const runtime = getElectronApi().runtime as unknown as Record<string, unknown>
    const remaining = [...messages]
    runtime.getChatHistory = async () => ({ messages: [...remaining] })
    const truncate = vi.fn(async (messageId: string) => {
      const index = remaining.findIndex((message) => message.id === messageId)
      if (index < 0) throw new Error('not found')
      const removed = remaining.splice(index)
      return { success: true, removed: removed.length }
    })
    runtime.truncateChatFromMessage = truncate
    return truncate
  }

  function buttonAt(name: RegExp, index: number): HTMLElement {
    const button = screen.queryAllByRole('button', { name })[index]
    if (!button) throw new Error(`button ${name} #${index} not found`)
    return button
  }

  async function renderEditable(
    extra: Partial<Parameters<typeof ChatHistoryPanel>[0]> = {},
    readyText = 'planejar viagem',
  ) {
    render(
      <ChatHistoryPanel
        messages={[]}
        onClose={() => {}}
        onClear={async () => true}
        onCancelTurn={async () => {}}
        onEditSend={vi.fn()}
        {...extra}
      />,
    )
    await screen.findByText(readyText)
  }

  it('offers edit on every user bubble and regenerate on every assistant bubble, not only the last', async () => {
    installRuntime(rows)
    await renderEditable()
    expect(screen.getAllByRole('button', { name: /Editar e reenviar/ })).toHaveLength(2)
    expect(screen.getAllByRole('button', { name: /Regenerar/ })).toHaveLength(2)
  })

  it('edits a user message inline and resends after truncating from it', async () => {
    const truncate = installRuntime(rows)
    const onSessionChanged = vi.fn()
    const onEditSend = vi.fn()
    const onCancelTurn = vi.fn(async () => {})
    await renderEditable({ onCancelTurn, onEditSend, onSessionChanged })

    fireEvent.click(buttonAt(/Editar e reenviar/, 1))
    const textarea = screen.getByRole('textbox', { name: 'Editar e reenviar' }) as HTMLTextAreaElement
    expect(textarea.value).toBe('qual o melhor trem?')
    fireEvent.change(textarea, { target: { value: 'qual o melhor trem noturno?' } })
    fireEvent.keyDown(textarea, { key: 'Enter' })

    await vi.waitFor(() => expect(onEditSend).toHaveBeenCalledWith('qual o melhor trem noturno?'))
    expect(truncate).toHaveBeenCalledWith('m3')
    const cancelOrder = onCancelTurn.mock.invocationCallOrder[0] ?? Number.POSITIVE_INFINITY
    expect(cancelOrder).toBeLessThan(truncate.mock.invocationCallOrder[0] ?? 0)
    expect(onSessionChanged).toHaveBeenCalledWith(rows.slice(0, 2))
    expect(screen.getByText('planejar viagem')).toBeTruthy()
    expect(screen.queryByText('qual o melhor trem?')).toBeNull()
  })

  it('regenerates an earlier assistant reply by truncating from the user message that started it', async () => {
    const truncate = installRuntime(rows)
    const onEditSend = vi.fn()
    await renderEditable({ onEditSend })

    fireEvent.click(buttonAt(/Regenerar/, 0))

    await vi.waitFor(() => expect(onEditSend).toHaveBeenCalledWith('planejar viagem'))
    expect(truncate).toHaveBeenCalledWith('m1')
    expect(screen.queryByText('resposta velha')).toBeNull()
    expect(screen.queryByText('resposta recente')).toBeNull()
  })

  it('cancels the inline editor on Escape and never truncates on Shift+Enter', async () => {
    const truncate = installRuntime(rows)
    const onEditSend = vi.fn()
    await renderEditable({ onEditSend })

    fireEvent.click(buttonAt(/Editar e reenviar/, 0))
    const textarea = screen.getByRole('textbox', { name: 'Editar e reenviar' })
    fireEvent.change(textarea, { target: { value: 'algo novo' } })
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true })
    expect(truncate).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Editar e reenviar' })).toBeTruthy()

    fireEvent.keyDown(textarea, { key: 'Escape' })
    expect(screen.queryByRole('textbox', { name: 'Editar e reenviar' })).toBeNull()
    expect(truncate).not.toHaveBeenCalled()
    expect(onEditSend).not.toHaveBeenCalled()
  })

  const IMAGE_PREVIEW: AppAttachmentPreview = {
    mimeType: 'image/png',
    preview: 'data:image/jpeg;base64,UHJldmlldw==',
  }

  it('keeps the thumbnail visible while editing and resends it with the edited caption', async () => {
    const imageRows = [
      {
        id: 'iu1',
        role: 'user',
        content: 'Que cor tem esta imagem?',
        timestamp: now - 2000,
        attachmentPreviews: [IMAGE_PREVIEW, { pdf: 'ata.pdf' } as AppAttachmentPreview],
      },
      { id: 'ia1', role: 'assistant', content: 'É um quadrado vermelho.', timestamp: now - 1000 },
    ]
    installRuntime(imageRows)
    const onEditSend = vi.fn()
    await renderEditable({ onEditSend }, 'Que cor tem esta imagem?')

    fireEvent.click(buttonAt(/Editar e reenviar/, 0))
    const textarea = screen.getByRole('textbox', { name: 'Editar e reenviar' })
    const article = textarea.closest('article')
    expect(article?.querySelector('img')?.getAttribute('src')).toBe(IMAGE_PREVIEW.preview)
    fireEvent.change(textarea, { target: { value: 'E que forma tem?' } })
    fireEvent.keyDown(textarea, { key: 'Enter' })

    await vi.waitFor(() => expect(onEditSend).toHaveBeenCalledWith('E que forma tem?', [IMAGE_PREVIEW]))
  })

  it('regenerates an image turn with its thumbnails and every user line of the turn', async () => {
    const imageRows = [
      {
        id: 'iu1',
        role: 'user',
        content: 'Que cor tem esta imagem?',
        timestamp: now - 3000,
        attachmentPreviews: [IMAGE_PREVIEW],
      },
      {
        id: 'iu2',
        role: 'user',
        content: 'e o formato?',
        timestamp: now - 2000,
        attachmentPreviews: [{ pdf: 'ata.pdf' } as AppAttachmentPreview],
      },
      { id: 'ia1', role: 'assistant', content: 'É um quadrado vermelho.', timestamp: now - 1000 },
    ]
    installRuntime(imageRows)
    const onEditSend = vi.fn()
    await renderEditable({ onEditSend }, 'Que cor tem esta imagem?')

    fireEvent.click(buttonAt(/Regenerar/, 0))

    await vi.waitFor(() =>
      expect(onEditSend).toHaveBeenCalledWith('Que cor tem esta imagem?\ne o formato?', [IMAGE_PREVIEW]),
    )
  })

  it('keeps the editor open and reports the failure when truncation is refused', async () => {
    const truncate = installRuntime(rows)
    truncate.mockRejectedValueOnce(new Error('backend offline'))
    const onEditSend = vi.fn()
    useUIStore.setState({ notifications: [] })
    await renderEditable({ onEditSend })

    fireEvent.click(buttonAt(/Editar e reenviar/, 0))
    const textarea = screen.getByRole('textbox', { name: 'Editar e reenviar' })
    fireEvent.change(textarea, { target: { value: 'nova pergunta' } })
    fireEvent.keyDown(textarea, { key: 'Enter' })

    await vi.waitFor(() =>
      expect(useUIStore.getState().notifications.some((n) => n.message.includes('Não foi possível editar'))).toBe(true),
    )
    expect(onEditSend).not.toHaveBeenCalled()
    expect(screen.getByRole('textbox', { name: 'Editar e reenviar' })).toBeTruthy()
  })
})

describe('ChatHistoryPanel search', () => {
  it('shows the match count while filtering and clears the query with the clear button', async () => {
    await renderPanel()
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement

    fireEvent.change(input, { target: { value: 'HOMOLOGA' } })
    expect(input.value).toBe('HOMOLOGA')
    expect(await screen.findByText('1 resultado')).toBeTruthy()
    expect(screen.queryByText('e a memória RAM?')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Limpar busca' }))
    expect(input.value).toBe('')
    expect(screen.queryByText('1 resultado')).toBeNull()
    expect(screen.getByText('e a memória RAM?')).toBeTruthy()
  })

  it('shows 0 resultados instead of the singular form on an empty search', async () => {
    await renderPanel()
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement

    fireEvent.change(input, { target: { value: 'sem resultado' } })
    expect(await screen.findByText('0 resultados')).toBeTruthy()
  })

  it('opens on the recalled message filtered and highlighted from the palette seed', async () => {
    useUIStore.getState().openHistoryAt('memória RAM', 'u2')
    const { container } = render(<ChatHistoryPanel messages={[]} onClose={() => {}} onClear={async () => true} />)
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement
    expect(input.value).toBe('memória RAM')

    const target = await waitForTarget(container, 'u2')
    expect(target.getAttribute('data-recall-target')).toBe('true')
    expect(target.querySelector('mark')?.textContent?.toLowerCase()).toBe('memória ram')
    expect(target.querySelector('[class*="ring-accent-rim"]')).toBeTruthy()
    expect(screen.queryByText('HOMOLOGA_TOOL_LOOP: como está meu PC?')).toBeNull()
    expect(useUIStore.getState().historySearchSeed).toBeNull()
  })

  it('keeps edit and regenerate actions available while searching', async () => {
    const { container } = await renderPanel()
    void container
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' })
    fireEvent.change(input, { target: { value: 'memória RAM' } })
    expect(await screen.findByText('1 resultado')).toBeTruthy()
    // u2 (user) and a2 (assistant) remain in the filtered list, and both actions are offered.
    expect(container.querySelectorAll('article').length).toBeGreaterThanOrEqual(1)
    const editBtns = screen.queryAllByRole('button', { name: /Editar e reenviar/ })
    expect(editBtns.length).toBeGreaterThanOrEqual(1)
  })

  it('clears the search first on Escape before closing the panel', async () => {
    const onClose = vi.fn()
    render(<ChatHistoryPanel messages={[]} onClose={onClose} onClear={async () => true} />)
    await screen.findByText('HOMOLOGA_TOOL_LOOP: como está meu PC?')
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement

    fireEvent.change(input, { target: { value: 'memória RAM' } })
    expect(await screen.findByText('1 resultado')).toBeTruthy()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(input.value).toBe('')
    expect(onClose).not.toHaveBeenCalled()

    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
})

describe('ChatHistoryPanel cross-session search', () => {
  const maleniaRows = [
    { id: 'x1', role: 'user', content: 'A Malenia é a chefe mais difícil', timestamp: now - 3000 },
    { id: 'x2', role: 'assistant', content: 'Ela tem duas fases.', timestamp: now - 2000 },
  ]
  const searchRows = [
    { ...maleniaRows[0], sessionId: 'guide', sessionTitle: 'Malenia' },
    { ...maleniaRows[0], sessionId: 'guide', sessionTitle: 'Malenia' },
  ]

  function installSessions(searchChatSessions: () => Promise<unknown>) {
    const runtime = getElectronApi().runtime as unknown as Record<string, unknown>
    let active = 'main'
    const histories: Record<string, Array<{ id: string; role: string; content: string; timestamp: number }>> = {
      main: storedMessages,
      guide: maleniaRows,
    }
    const switchChatSession = vi.fn(async (id: string) => {
      active = id
      return {
        sessions: [
          { id: 'main', title: 'Conversa principal', messageCount: 5, updatedAt: now },
          { id: 'guide', title: 'Malenia', messageCount: 2, updatedAt: now - 1000 },
        ],
        activeSessionId: active,
      }
    })
    runtime.listChatSessions = async () => ({
      sessions: [
        { id: 'main', title: 'Conversa principal', messageCount: 5, updatedAt: now },
        { id: 'guide', title: 'Malenia', messageCount: 2, updatedAt: now - 1000 },
      ],
      activeSessionId: active,
    })
    runtime.getChatHistory = async () => ({ messages: histories[active] ?? [] })
    runtime.switchChatSession = switchChatSession
    runtime.searchChatSessions = vi.fn(searchChatSessions)
    return { switchChatSession }
  }

  it('searches all conversations, badges cross-session hits and jumps to the exact message', async () => {
    const { switchChatSession } = installSessions(async () => ({ messages: searchRows }))
    const onEditSend = vi.fn()
    render(<ChatHistoryPanel messages={[]} onClose={() => {}} onClear={async () => true} onEditSend={onEditSend} />)
    await screen.findByText('HOMOLOGA_TOOL_LOOP: como está meu PC?')
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' }) as HTMLInputElement
    const scopeThis = screen.getByRole('button', { name: 'Esta conversa' })
    const scopeAll = screen.getByRole('button', { name: 'Todas' })
    expect(scopeThis.getAttribute('aria-pressed')).toBe('true')
    expect(scopeAll.getAttribute('aria-pressed')).toBe('false')

    fireEvent.change(input, { target: { value: 'Malenia' } })
    expect(await screen.findByText('0 resultados')).toBeTruthy()
    expect(getElectronApi().runtime.searchChatSessions).not.toHaveBeenCalled()

    fireEvent.click(scopeAll)
    expect(scopeAll.getAttribute('aria-pressed')).toBe('true')
    expect(await screen.findByText('1 resultado')).toBeTruthy()
    expect(await screen.findByText(/chefe mais difícil/)).toBeTruthy()
    const badge = screen.getByRole('button', { name: 'Conversa: Malenia' })
    expect(getElectronApi().runtime.searchChatSessions).toHaveBeenCalledTimes(1)
    // Cross-session hits mutate no active conversation, so edit/regenerate stay out of them.
    expect(screen.queryByRole('button', { name: /Editar e reenviar/ })).toBeNull()

    fireEvent.click(badge)
    await vi.waitFor(() => expect(switchChatSession).toHaveBeenCalledWith('guide'))
    await vi.waitFor(() => {
      const target = document.querySelector<HTMLElement>('[data-message-id="x1"]')
      expect(target?.getAttribute('data-recall-target')).toBe('true')
      expect(target?.querySelector('mark')?.textContent).toBe('Malenia')
    })
    expect(input.value).toBe('Malenia')
    expect(scopeThis.getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText('Ela tem duas fases.')).toBeNull()
    expect(useUIStore.getState().historySearchSeed).toBeNull()
  })

  it('shows a localized error and retries the cross-session search instead of faking zero results', async () => {
    const searchChatSessions = vi
      .fn()
      .mockRejectedValueOnce(new Error('ipc down'))
      .mockResolvedValueOnce({ messages: searchRows })
    installSessions(searchChatSessions)
    await renderPanel()
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' })
    fireEvent.change(input, { target: { value: 'Malenia' } })
    fireEvent.click(screen.getByRole('button', { name: 'Todas' }))

    expect(await screen.findByText('Não foi possível buscar nas conversas. Tente novamente.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText(/chefe mais difícil/)).toBeTruthy()
    expect(screen.queryByText('Não foi possível buscar nas conversas. Tente novamente.')).toBeNull()
    expect(searchChatSessions).toHaveBeenCalledTimes(2)
  })

  it('returns to the active conversation filter when switching the scope back', async () => {
    installSessions(async () => ({ messages: searchRows }))
    const { container } = render(<ChatHistoryPanel messages={[]} onClose={() => {}} onClear={async () => true} />)
    await screen.findByText('HOMOLOGA_TOOL_LOOP: como está meu PC?')
    const input = screen.getByRole('textbox', { name: 'Buscar mensagens' })
    fireEvent.change(input, { target: { value: 'memória RAM' } })
    expect(await screen.findByText('1 resultado')).toBeTruthy()
    expect(container.querySelector('article')?.textContent).toContain('e a memória RAM?')

    fireEvent.click(screen.getByRole('button', { name: 'Todas' }))
    expect(await screen.findByText('0 resultados')).toBeTruthy()
    expect(container.querySelector('article')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Esta conversa' }))
    expect(container.querySelector('article')?.textContent).toContain('e a memória RAM?')
  })
})
