import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expectFullyShown } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// The three permission modes after Mika read the screen, when the old lock turned every click into a
// question marked "irreversible".
type Runtime = {
  executeTool(name: string, args: unknown): Promise<{ success?: boolean; error?: string }>
  onToolApprovalRequest(callback: () => void): () => void
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
  getSettingsConfig(): Promise<{ config: { brain?: { permissionMode?: string } } }>
}

const PIXEL =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
// Neither message says "clica" nor "envia": the user's own words would free the action before anyone weighs it.
const CLICK = 'HOMOLOGA_PARES: combina os pares desse exercício'
const SEND = 'HOMOLOGA_PARES_BOTAO: combina os pares desse exercício'
const CALCULATOR = 'HOMOLOGA_CALCULADORA_APELIDO: abre a calculadora'
const ERASE = 'HOMOLOGA_APROVACAO: apaga tudo'

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function openPermissions(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Permissões')
  await settings.keyboard.press('Enter')
  return settings
}

test('automatic asks before what may be dangerous, yolo only before what has no undo', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  const dialog = page.getByRole('dialog')
  const warning = dialog.getByRole('alert')

  await api.evaluate((r) => r.saveSetting('computer-use.enabled', true))
  await api.evaluate((r) => r.saveSetting('llm.lazyTools', false))
  await api.evaluate((r) => r.saveSetting('vision.enabled', true))
  const readScreen = async () => {
    const read = await api.evaluate(
      (r, imageBase64) => r.executeTool('vision_read', { action: 'describe', imageBase64, prompt: 'Descreva.' }),
      PIXEL,
    )
    expect(read.success, `the screen was read, so the guard is up: ${read.error ?? ''}`).toBe(true)
  }
  await readScreen()

  await page.evaluate(() => {
    const counter = window as unknown as { approvals: number; electronAPI: { runtime: Runtime } }
    counter.approvals = 0
    counter.electronAPI.runtime.onToolApprovalRequest(() => {
      counter.approvals += 1
    })
  })
  const approvals = () => page.evaluate(() => (window as unknown as { approvals: number }).approvals)
  /** Sends the message, denies the dialog when there is one, and tells whether it opened and was marked critical. */
  const asks = async (text: string, artifact?: string) => {
    const before = await approvals()
    let answered = false
    const turn = api.evaluate((r, message) => r.sendChatMessage(message), text).then(() => {
      answered = true
    })
    await expect.poll(async () => answered || (await approvals()) > before, { timeout: 60_000 }).toBe(true)
    if ((await approvals()) === before) return { asked: false, critical: false }
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId('action-summary')).toHaveAttribute('aria-busy', 'false', { timeout: 30_000 })
    const critical = (await warning.count()) > 0
    if (artifact) await page.screenshot({ path: artifactPath(artifact) })
    // The whole explanation and the exact call fit without scrolling, with the answers under them.
    await expectFullyShown(dialog.getByTestId('action-summary').locator('p'))
    await expectFullyShown(dialog.getByTestId('exact-action'))
    await expectFullyShown(dialog.getByRole('button', { name: 'Permitir', exact: true }))
    await dialog.getByRole('button', { name: 'Negar', exact: true }).click()
    await expect(dialog).toBeHidden()
    await turn
    return { asked: true, critical }
  }
  const mode = (value: string) => api.evaluate((r, saved) => r.saveSetting('brain.permissionMode', saved), value)

  await mode('ask')
  const ask = { click: await asks(CLICK, 'permission-modes-ask-click.png') }
  await mode('auto')
  const auto = {
    click: await asks(CLICK),
    calculator: await asks(CALCULATOR),
    send: await asks(SEND, 'permission-modes-auto-send.png'),
  }
  await mode('yolo')
  const yolo = {
    click: await asks(CLICK),
    calculator: await asks(CALCULATOR),
    send: await asks(SEND),
    erase: await asks(ERASE, 'permission-modes-yolo-erase.png'),
  }

  const no = { asked: false, critical: false }
  const ordinary = { asked: true, critical: false }
  expect(ask).toEqual({ click: ordinary })
  expect(auto).toEqual({ click: no, calculator: no, send: ordinary })
  expect(yolo).toEqual({ click: no, calculator: no, send: no, erase: { asked: true, critical: true } })

  const settings = await openPermissions(page)
  const modes = settings.getByRole('radiogroup', { name: 'Modo de permissão' })
  await expect(modes.getByRole('radio', { name: /YOLO/ })).toBeChecked()
  await modes.getByRole('radio', { name: /Automático/ }).click()
  await expect
    .poll(() => api.evaluate(async (r) => (await r.getSettingsConfig()).config.brain?.permissionMode))
    .toBe('auto')
  await settings.screenshot({ path: artifactPath('permission-modes-settings.png') })

  writeArtifact('permission-modes', { ask, auto, yolo })
})
