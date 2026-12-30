// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { useVoiceTurnStore } from '../../../store/useVoiceTurnStore'
import { VoiceTurnNotice } from '../VoiceTurnNotice'

const ANCHOR = { x: 100, y: 160, width: 288, height: 300 }

beforeAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
afterAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
afterEach(() => {
  cleanup()
  useVoiceTurnStore.getState().reset()
})

describe('VoiceTurnNotice', () => {
  it('shows why the voice changed and lets the user dismiss it', () => {
    useVoiceTurnStore.getState().showFallback({
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: 'Missing credentials for selected provider',
      at: 1,
    })
    render(<VoiceTurnNotice anchor={ANCHOR} />)
    expect(screen.getByTestId('voice-turn-fallback').textContent).toContain('elevenlabs falhou; usando supertonic')
    expect(screen.getByTestId('voice-turn-fallback').textContent).toContain('Missing credentials for selected provider')
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso de voz' }))
    expect(screen.queryByTestId('voice-turn-fallback')).toBeNull()
  })

  it('shows what Mika heard when the user talked over her', () => {
    useVoiceTurnStore.getState().showInterruption({ transcript: 'Espera, eu quero perguntar...', at: 2 })
    render(<VoiceTurnNotice anchor={ANCHOR} />)
    expect(screen.getByTestId('voice-turn-interruption').textContent).toContain(
      'Interrompida: Espera, eu quero perguntar...',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar aviso de interrupção' }))
    expect(screen.queryByTestId('voice-turn-interruption')).toBeNull()
  })

  it('keeps a dismissed fallback hidden even if the same cause fires again', () => {
    const notice = {
      requestedProvider: 'elevenlabs',
      actualProvider: 'supertonic',
      reason: 'Missing credentials for selected provider',
      at: 1,
    }
    expect(useVoiceTurnStore.getState().showFallback(notice)).toBe(true)
    act(() => useVoiceTurnStore.getState().dismissFallback())
    expect(useVoiceTurnStore.getState().showFallback({ ...notice, at: 2 })).toBe(false)
    render(<VoiceTurnNotice anchor={ANCHOR} />)
    expect(screen.queryByTestId('voice-turn-fallback')).toBeNull()
  })
})
