// @vitest-environment jsdom
import type { GlobalShortcutsReply, GlobalShortcutsRequest } from '@mika/sdk/contracts'
import { setLocale, whenLocaleReady } from '@mika/sdk/i18n'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GLOBAL_SHORTCUTS } from '../../../../lib/app-shortcuts'
import { useShortcutKey } from '../../../../lib/shortcut-state'
import { ShortcutsPanel } from '../ShortcutsPanel'

let rows: GlobalShortcutsReply['shortcuts']
let refusal: GlobalShortcutsReply['refusal']
let sent: GlobalShortcutsRequest[]

vi.mock('../../../../lib/shell-api', () => ({
  getElectronApi: () => ({ runtime: { globalShortcuts, onConfigChanged: () => () => {} } }),
}))

async function globalShortcuts(request: GlobalShortcutsRequest): Promise<GlobalShortcutsReply> {
  sent.push(request)
  if (!refusal && request.action === 'set') update(request.id, { accelerator: request.accelerator })
  if (!refusal && request.action === 'enable') update(request.id, { enabled: request.enabled })
  return { shortcuts: rows, refusal }
}

function update(id: string, change: Partial<GlobalShortcutsReply['shortcuts'][number]>) {
  rows = rows.map((row) => (row.id === id ? { ...row, ...change } : row))
}

/** Stands for the dock and menu hints, which read the same state. */
function Hint() {
  return <output aria-label="dica">{useShortcutKey()('toggleMic') ?? 'sem tecla'}</output>
}

const press = (init: KeyboardEventInit) =>
  act(async () => {
    fireEvent.keyDown(window, init)
    fireEvent.keyUp(window, init)
  })
const click = (name: string) => act(async () => screen.getByRole('button', { name }).click())
const hint = () => screen.getByRole('status', { name: 'dica' }).textContent
const lastSent = () => sent.at(-1)

describe('shortcuts tab', () => {
  beforeAll(async () => {
    setLocale('pt-BR')
    await whenLocaleReady()
  })
  beforeEach(async () => {
    rows = GLOBAL_SHORTCUTS.map(({ id, accelerator }) => ({ id, accelerator, enabled: true, active: true }))
    refusal = null
    sent = []
    render(
      <>
        <Hint />
        <ShortcutsPanel />
      </>,
    )
    await act(async () => {})
  })
  afterEach(cleanup)

  it('records the next combination and the hints elsewhere follow it', async () => {
    await click('Trocar: Liga/desliga o microfone')
    await press({ code: 'ControlLeft', key: 'Control', ctrlKey: true })
    expect(lastSent()).toEqual({ action: 'record' })

    await press({ code: 'KeyJ', key: 'j', ctrlKey: true, altKey: true })
    expect(lastSent()).toEqual({ action: 'set', id: 'toggleMic', accelerator: 'CommandOrControl+Alt+J' })
    expect(hint()).toBe('Ctrl+Alt+J')
  })

  it('Esc gives up and gives the keys back without changing anything', async () => {
    await click('Trocar: Liga/desliga o microfone')
    await press({ code: 'Escape', key: 'Escape' })
    expect(lastSent()).toEqual({ action: 'cancel' })
    await press({ code: 'KeyJ', key: 'j', ctrlKey: true })
    expect(sent.some((request) => request.action === 'set')).toBe(false)
  })

  it('a refused key says which shortcut has it', async () => {
    await click('Trocar: Liga/desliga o microfone')
    refusal = { reason: 'taken', by: 'pushToTalk' }
    await press({ code: 'F8', key: 'F8' })
    expect(screen.getByRole('alert').textContent).toContain('F8 já é de "Segurar para falar"')
  })

  it('a shortcut turned off disappears from the hints and one the system refused is explained', async () => {
    await act(async () => screen.getByRole('switch', { name: 'Liga/desliga o microfone' }).click())
    expect(lastSent()).toEqual({ action: 'enable', id: 'toggleMic', enabled: false })
    expect(hint()).toBe('sem tecla')

    update('muteSpeech', { active: false })
    await act(async () => screen.getByRole('switch', { name: 'Perguntar sobre a tela' }).click())
    expect(screen.getByRole('alert').textContent).toContain('o sistema recusou essa tecla')
  })

  // Registered while still held, the new key would fire on the auto-repeat of the press that chose it.
  it('waits for the key to go up before registering it', async () => {
    await click('Trocar: Liga/desliga o microfone')
    await act(async () => void fireEvent.keyDown(window, { code: 'F7', key: 'F7' }))
    expect(lastSent()).toEqual({ action: 'record' })
    await act(async () => void fireEvent.keyUp(window, { code: 'F7', key: 'F7' }))
    expect(lastSent()).toEqual({ action: 'set', id: 'toggleMic', accelerator: 'F7' })
  })

  it('leaving the tab before the recording even starts gives the keys back', async () => {
    const button = screen.getByRole('button', { name: 'Trocar: Liga/desliga o microfone' })
    act(() => button.click())
    cleanup()
    await act(async () => {})
    expect(lastSent()).toEqual({ action: 'cancel' })
  })

  it('leaving the tab while recording gives the keys back', async () => {
    await click('Trocar: Liga/desliga o microfone')
    cleanup()
    expect(lastSent()).toEqual({ action: 'cancel' })
  })
})
