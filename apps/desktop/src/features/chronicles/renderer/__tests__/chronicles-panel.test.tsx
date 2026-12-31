// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getElectronApi } from '../../../../renderer/src/lib/shell-api'
import type { ChronicleChapter } from '../chronicles-api'
import { ChroniclesPanel } from '../chronicles-panel'

const now = Date.now()
const sessions = [
  { id: 'main', title: 'Conversa principal', messageCount: 1, updatedAt: now },
  { id: 'malenia', title: 'Malenia', messageCount: 4, updatedAt: now + 1 },
]

function chapter(id: string, title: string, parentId: string | null = null): ChronicleChapter {
  return {
    id,
    title,
    scene: `${title} — cena real da conversa.`,
    choices: [
      { id: 'c1', text: 'Enfrentar de frente' },
      { id: 'c2', text: 'Estudar a lâmina' },
      { id: 'c3', text: 'Pedir ajuda' },
    ],
    sourceSessionId: 'malenia',
    sourceTitle: 'Malenia',
    parentId,
    chosenChoiceId: null,
    chosenText: null,
    createdAt: now,
  }
}

let chapters: ChronicleChapter[] = []
let nextCreateError: string | null = null
const switchChatSession = vi.fn(async (sessionId: string) => ({
  session: sessions.find((session) => session.id === sessionId) ?? sessions[0],
  sessions,
  activeSessionId: sessionId,
}))
const pluginRpc = vi.fn(async (request: { method: string; args?: Record<string, unknown> }) => {
  const ok = (data: unknown) => ({ success: true, data: { success: true, data } })
  if (request.method === 'chronicles_list') return ok({ chapters, character: 'Mika' })
  if (request.method === 'chronicles_create') {
    if (nextCreateError) return { success: true, data: { success: false, error: nextCreateError } }
    const created = chapter('ch_new', 'A Dança das Asas')
    chapters = [...chapters, created]
    return ok({ chapter: created })
  }
  if (request.method === 'chronicles_choose') {
    const parent = chapters.find((item) => item.id === request.args?.chapterId) as ChronicleChapter
    const index = Number(request.args?.choice)
    const picked = parent.choices[index]
    const child = chapter('ch_child', 'O Salto', parent.id)
    chapters = chapters.map((item) =>
      item.id === parent.id ? { ...item, chosenChoiceId: picked.id, chosenText: picked.text } : item,
    )
    chapters = [...chapters, child]
    return ok({ chapter: child })
  }
  if (request.method === 'chronicles_speak') return ok({ spoken: true })
  return { success: true, data: { success: false, error: 'not_found' } }
})

beforeEach(() => {
  chapters = []
  nextCreateError = null
  switchChatSession.mockClear()
  pluginRpc.mockClear()
  const runtime = {
    listChatSessions: async () => ({ sessions, activeSessionId: 'main' }),
    switchChatSession,
    getUiPrefs: async () => ({ locale: 'pt-BR' }),
    onConfigChanged: () => () => {},
  }
  ;(window as unknown as { electronAPI: unknown }).electronAPI = { runtime, shell: { pluginRpc } }
  Object.assign((getElectronApi() as unknown as { runtime: Record<string, unknown> }).runtime, runtime)
  Object.assign((getElectronApi() as unknown as { shell: Record<string, unknown> }).shell, { pluginRpc })
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('ChroniclesPanel', () => {
  it('writes a chapter from the picked real conversation, continues it by a choice and speaks it', async () => {
    render(<ChroniclesPanel config={{ 'chronicles.enabled': true }} onSave={async () => {}} />)
    const malenia = (await screen.findByRole('radio', { name: /Malenia/ })) as HTMLElement
    fireEvent.click(malenia)

    fireEvent.click(screen.getByTestId('chronicles-write'))
    await vi.waitFor(() =>
      expect(screen.getByTestId('chronicles-active-chapter').textContent).toContain('A Dança das Asas'),
    )
    expect(screen.getByTestId('chronicles-scene').textContent).toContain('A Dança das Asas')
    expect(screen.getAllByTestId('chronicles-choice')).toHaveLength(3)
    expect(pluginRpc).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'chronicles_create', args: { sessionId: 'malenia' } }),
    )

    fireEvent.click(screen.getAllByTestId('chronicles-choice')[1] as HTMLElement)
    await vi.waitFor(() => expect(screen.getByTestId('chronicles-active-chapter').textContent).toContain('O Salto'))
    expect(screen.getByTestId('chronicles-chain').textContent).toContain('A Dança das Asas')
    expect(pluginRpc).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'chronicles_choose', args: { chapterId: 'ch_new', choice: 1 } }),
    )
    const chainItems = screen.getAllByTestId('chronicles-chain-item')
    expect(chainItems).toHaveLength(2)
    fireEvent.click(chainItems[0] as HTMLElement)
    expect(screen.getByText(/Você escolheu: Estudar a lâmina/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /Ouvir capítulo/ }))
    await vi.waitFor(() =>
      expect(pluginRpc).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'chronicles_speak', args: { chapterId: 'ch_new' } }),
      ),
    )

    const back = screen.getByRole('button', { name: /Voltar ao chat/ }) as HTMLButtonElement
    await vi.waitFor(() => expect(back.disabled).toBe(false))
    fireEvent.click(back)
    await vi.waitFor(() => expect(switchChatSession).toHaveBeenCalledWith('malenia'))
    expect(localStorage.getItem('mika.chat.requestedSessionId')).toMatch(/^malenia:/)
  })

  it('maps a backend refusal to the localized alert and keeps the chapter list', async () => {
    nextCreateError = 'llm_unavailable'
    render(<ChroniclesPanel config={{ 'chronicles.enabled': true }} onSave={async () => {}} />)
    await screen.findByText(/Conversa principal/)
    fireEvent.click(screen.getByTestId('chronicles-write'))
    expect((await screen.findByTestId('chronicles-error')).textContent).toContain('Não consegui falar com o modelo')
  })

  it('shows the disabled notice and does not ask the backend for chapters when switched off', async () => {
    render(<ChroniclesPanel config={{ 'chronicles.enabled': false }} onSave={async () => {}} />)
    expect(screen.getByText(/As Crônicas estão desligadas/)).toBeTruthy()
    expect(pluginRpc).not.toHaveBeenCalled()
    expect((screen.getByTestId('chronicles-write') as HTMLButtonElement).disabled).toBe(true)
  })
})
