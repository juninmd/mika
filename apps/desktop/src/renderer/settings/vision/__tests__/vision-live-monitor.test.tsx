// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type Payload = {
  analysis: string
  reading?: { provider: string; model: string; durationMs: number }
  foregroundApp?: { title?: string; processName?: string }
}

const listeners = new Set<(payload: Payload) => void>()
const executeTool = vi.fn()
/** What the app process holds; it outlives the settings window. */
let watchStatus: { outcome: string; at: number } | null = null
let kept: (Payload & { at: number })[] = []

vi.mock('../../../src/lib/shell-api', () => ({
  getElectronApi: () => ({
    runtime: {
      executeTool,
      getVisionHistory: async () => [...kept],
      getVisionWatchStatus: async () => watchStatus,
      clearVisionHistory: async () => {
        kept = []
      },
      onScreenObservation: (callback: (payload: Payload) => void) => {
        listeners.add(callback)
        return () => listeners.delete(callback)
      },
    },
  }),
}))

const { useVisionMonitorStore } = await import('../vision-monitor-store')
const { VisionLiveMonitor } = await import('../vision-live-monitor')

const mount = (canCapture = true) => render(<VisionLiveMonitor canCapture={canCapture} />)
const observe = (analysis: string, title: string) =>
  act(() => {
    const payload = { analysis, foregroundApp: { title }, at: Date.now() }
    kept.push(payload)
    for (const notify of listeners) notify(payload)
  })
const refreshButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Atualizar agora' })

describe('live monitor', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  beforeEach(() => {
    executeTool.mockReset()
    kept = []
    watchStatus = null
    useVisionMonitorStore.setState({ observations: [], lastAt: 0 })
  })
  afterEach(() => cleanup())

  it('keeps showing what Mika sees, live, while the section is collapsed', () => {
    mount()
    observe('Editando código', 'VS Code')
    fireEvent.click(screen.getByRole('button', { name: 'Recolher Monitor ao Vivo' }))
    expect(screen.getByText('Editando código')).toBeTruthy()

    observe('Vendo um vídeo', 'YouTube')
    expect(screen.getByRole('button', { name: 'Expandir Monitor ao Vivo' })).toBeTruthy()
    expect(screen.getByText('Vendo um vídeo')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Expandir Monitor ao Vivo' }))
    expect(screen.getByText('Editando código')).toBeTruthy()
  })

  it('keeps the history when the user leaves the Vision tab and comes back', () => {
    mount()
    observe('Lendo um artigo', 'Firefox')
    cleanup()
    mount()
    expect(screen.getByText('Lendo um artigo')).toBeTruthy()
  })

  it('brings the history back after the settings window is closed and reopened', async () => {
    kept = [
      { analysis: 'Leitura antiga', foregroundApp: { title: 'Steam' }, at: Date.now() - 60_000 },
      { analysis: 'Leitura recente', foregroundApp: { title: 'Discord' }, at: Date.now() - 30_000 },
    ]
    mount()
    expect(await screen.findByText('Leitura recente')).toBeTruthy()
    expect(screen.getByText('Leitura antiga')).toBeTruthy()
    expect(screen.getByText('30s atrás')).toBeTruthy()
  })

  it('clear wipes the readings from the app too, not only from the screen', async () => {
    mount()
    observe('Extrato do banco', 'Firefox')
    fireEvent.click(screen.getByRole('button', { name: 'Limpar monitor' }))
    await vi.waitFor(() => expect(screen.queryByText('Extrato do banco')).toBeNull())
    expect(kept).toEqual([])
  })

  it('explains why the last periodic look brought nothing new', async () => {
    watchStatus = { outcome: 'providerBlocked', at: Date.now() - 12_000 }
    mount()
    expect(await screen.findByText(/o provedor de visão travou/)).toBeTruthy()
    expect(screen.getByText('(12s atrás)')).toBeTruthy()
  })

  it('shows the whole latest analysis and opens a long history item in full', () => {
    const long = `${'O usuário revisa um pull request. '.repeat(10)}Há um erro na linha 42.`
    mount()
    observe(long, 'GitHub')
    expect(screen.getByText(/Há um erro na linha 42\.$/)).toBeTruthy()

    observe('Mesa de jogo', 'Steam')
    expect(screen.queryByText(/linha 42/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Ver tudo' }))
    expect(screen.getByText(/linha 42/)).toBeTruthy()
    expect(screen.getByText('GitHub')).toBeTruthy()
  })

  it('tells which model read the screen and how long it took', () => {
    mount()
    act(() => {
      for (const notify of listeners)
        notify({ analysis: 'Lendo', reading: { provider: 'openrouter', model: 'deepseek/v4.1', durationMs: 2340 } })
    })
    expect(screen.getByText('Lida por deepseek/v4.1 em 2,3 s')).toBeTruthy()
  })

  it('refresh asks for a real capture and says why when there is none', async () => {
    executeTool.mockResolvedValue({
      success: false,
      error: 'Screen capture returned empty result',
      errorCode: 'unavailable',
    })
    mount()
    fireEvent.click(refreshButton())
    expect(executeTool).toHaveBeenCalledWith(
      'vision_capture',
      expect.objectContaining({ action: 'screenshot' }),
      'background',
    )
    expect((await screen.findByRole('alert')).textContent).toContain('Não consegui capturar a tela')
    expect(refreshButton().disabled).toBe(false)
  })

  it('does not offer a refresh the privacy gate would refuse', () => {
    mount(false)
    expect(refreshButton().disabled).toBe(true)
  })
})
