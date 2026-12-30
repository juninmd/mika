// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SensesMonitor } from '../SensesMonitor'

type PausedListener = (payload: { paused: boolean }) => void

const bridge = vi.hoisted(() => ({
  paused: false,
  toggles: 0,
  listener: null as PausedListener | null,
  toggleSenses: vi.fn(),
  api: null as unknown,
}))

vi.mock('../../lib/shell-api', () => ({
  getElectronApi: () => bridge.api,
}))

beforeEach(() => {
  bridge.paused = false
  bridge.toggles = 0
  bridge.listener = null
  bridge.toggleSenses = vi.fn(async () => {
    bridge.toggles++
    bridge.paused = !bridge.paused
    return bridge.paused
  })
  bridge.api = {
    runtime: {
      getHealth: async () => ({ sensesPaused: bridge.paused }),
      getUiPrefs: async () => ({ locale: 'pt-BR' }),
      onConfigChanged: () => () => {},
      onSensesPaused: (listener: PausedListener) => {
        bridge.listener = listener
        return () => {}
      },
      onScreenObservation: () => () => {},
      onActivity: () => () => {},
    },
    shell: { toggleSenses: bridge.toggleSenses },
  }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function renderMonitor(overrides: { onScreenAsk?: () => void; onUnmuteSpeech?: () => void } = {}) {
  return render(
    <SensesMonitor
      micEnabled
      vadIsSpeaking={false}
      ttsIsPlaying={false}
      visionEnabled
      memoryEnabled
      appStatus="idle"
      activeTool={null}
      speechMutedRemainingMs={0}
      onUnmuteSpeech={overrides.onUnmuteSpeech ?? (() => {})}
      onScreenAsk={overrides.onScreenAsk ?? (() => {})}
    />,
  )
}

const sensesStatus = () => screen.getByRole('status', { name: 'Monitor de sentidos da Mika' })

describe('senses control bar', () => {
  it('pauses and resumes mic and screen from the ear dot, turning every dot off behind the paused chip', async () => {
    const { container } = renderMonitor()
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('false'))

    const ear = screen.getByRole('button', { name: /Escuta:.*Pausar sentidos/ })
    expect(ear.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(ear)

    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('true'))
    expect(bridge.toggleSenses).toHaveBeenCalledOnce()
    const chip = screen.getByTestId('senses-paused-chip')
    expect(chip.textContent).toContain('Sentidos pausados')
    expect(screen.getByRole('group', { name: 'Controles dos sentidos' })).toBeTruthy()
    const labels = [...container.querySelectorAll('fieldset [aria-label]')].map((el) => el.getAttribute('aria-label'))
    expect(labels).toHaveLength(5)
    for (const label of labels) expect(label, String(label)).toMatch(/pausada/)

    const resume = screen.getByRole('button', { name: /Escuta: pausada\. Retomar sentidos/ })
    expect(resume.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(resume)

    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('false'))
    expect(screen.queryByTestId('senses-paused-chip')).toBeNull()
    expect(screen.getByRole('button', { name: /Escuta:.*Pausar sentidos/ }).getAttribute('aria-pressed')).toBe('false')
  })

  it('follows the SensesPaused event from the tray/shortcut without a local flag', async () => {
    renderMonitor()
    await waitFor(() => expect(bridge.listener).not.toBeNull())

    act(() => bridge.listener?.({ paused: true }))
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('true'))
    expect(screen.getByTestId('senses-paused-chip').textContent).toContain('Sentidos pausados')
    expect(bridge.toggleSenses).not.toHaveBeenCalled()

    act(() => bridge.listener?.({ paused: false }))
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('false'))
  })

  it('opens Screen Ask from the eye while active and resumes when paused', async () => {
    const onScreenAsk = vi.fn()
    renderMonitor({ onScreenAsk })
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('false'))

    const eye = screen.getByRole('button', { name: /Visão:.*Perguntar sobre a tela/ })
    expect(eye.getAttribute('aria-pressed')).toBeNull()
    fireEvent.click(eye)
    expect(onScreenAsk).toHaveBeenCalledOnce()
    expect(bridge.toggleSenses).not.toHaveBeenCalled()

    act(() => {
      bridge.paused = true
      bridge.listener?.({ paused: true })
    })
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('true'))
    fireEvent.click(screen.getByRole('button', { name: /Visão: pausada\. Retomar sentidos/ }))
    await waitFor(() => expect(bridge.toggleSenses).toHaveBeenCalledOnce())
    await waitFor(() => expect(sensesStatus().getAttribute('data-senses-paused')).toBe('false'))
  })

  it('keeps the mouth dot as the one-click speech unmute', async () => {
    const onUnmuteSpeech = vi.fn()
    render(
      <SensesMonitor
        micEnabled
        vadIsSpeaking={false}
        ttsIsPlaying={false}
        visionEnabled
        memoryEnabled
        appStatus="idle"
        activeTool={null}
        speechMutedRemainingMs={60_000}
        onUnmuteSpeech={onUnmuteSpeech}
        onScreenAsk={() => {}}
      />,
    )
    const unmute = await screen.findByRole('button', { name: /Voz: silenciada · 01:00\. Reativar voz/ })
    fireEvent.click(unmute)
    expect(onUnmuteSpeech).toHaveBeenCalledOnce()
  })
})
