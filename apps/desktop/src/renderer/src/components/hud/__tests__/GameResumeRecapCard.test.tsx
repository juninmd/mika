// @vitest-environment jsdom
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { GameResumeRecapCard } from '../GameResumeRecapCard'

vi.mock('../../../lib/shell-api', () => ({
  getElectronApi: () => {
    throw new Error('renderer sem bridge no teste')
  },
}))

const ANCHOR = { x: 12, y: 12, width: 260, height: 30 }
const RECAP = { game: 'Hollow Knight', summary: 'Derrotou o Hornet.', places: ['Dirtmouth'] }

beforeAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
afterAll(async () => {
  setLocale('pt-BR')
  await whenLocaleReady()
})
afterEach(cleanup)

describe('GameResumeRecapCard', () => {
  it('shows the stored recap and asks Mika through the chat, never a canned answer', () => {
    const onAsk = vi.fn()
    render(<GameResumeRecapCard recap={RECAP} anchor={ANCHOR} onAsk={onAsk} onDismiss={vi.fn()} />)
    expect(screen.getByText('Derrotou o Hornet.')).toBeTruthy()
    expect(screen.getByText('Última sessão')).toBeTruthy()
    expect(screen.getByText('Últimos lugares: Dirtmouth')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Perguntar à Mika onde paramos, sem spoilers' }))
    expect(onAsk).toHaveBeenCalledWith(
      'Onde paramos? Me resume a última sessão deste jogo sem spoilers do que eu ainda não joguei.',
    )
  })

  it('dismisses the card with its own button', () => {
    const onDismiss = vi.fn()
    render(<GameResumeRecapCard recap={RECAP} anchor={ANCHOR} onAsk={vi.fn()} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByRole('button', { name: 'Dispensar resumo' }))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
