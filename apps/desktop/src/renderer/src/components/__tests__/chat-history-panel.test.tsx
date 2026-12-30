// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useUIStore } from '../../store/useUIStore'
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
  ;(window as unknown as { electronAPI: unknown }).electronAPI = {
    runtime: {
      getChatHistory: async () => ({ messages: storedMessages }),
      listChatSessions: async () => ({
        sessions: [{ id: 'main', title: 'Conversa principal', messageCount: 5, updatedAt: now }],
        activeSessionId: 'main',
      }),
      getUiPrefs: async () => ({ locale: 'pt-BR' }),
      onConfigChanged: () => () => {},
      saveSetting: async () => ({ success: true }),
      clearChatHistory: async () => ({ success: true }),
      reportChatResponse: async () => ({ file: 'reports/local.json' }),
    },
  }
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
