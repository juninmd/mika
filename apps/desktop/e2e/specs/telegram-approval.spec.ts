import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import type { PhoneMessage } from '../fixtures/fake-telegram'
import { expect, test } from '../fixtures/tauri-app'

// The owner asks from the phone and answers the permission request there: the dialog of the computer closes by
// itself. Off by default, only the person being answered, and never what cannot be undone.
const OWNER = 4242
const OPEN = 'HOMOLOGA_CELULAR: abre a calculadora'
const ERASE = 'HOMOLOGA_CELULAR_APAGA: apaga meu histórico'

type ToolResult = { name: string; success?: boolean; error?: string }
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  onToolResult(listener: (result: ToolResult) => void): () => void
}
type Scope = { electronAPI: { runtime: Runtime }; toolResults: ToolResult[] }

async function openIntegrations(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Integrações')
  await settings.keyboard.press('Enter')
  return settings
}

test('a permission asked for from Telegram is answered there, except what cannot be undone', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await page.evaluate(async () => {
    const scope = window as unknown as Scope
    await scope.electronAPI.runtime.saveSetting('brain.permissionMode', 'ask')
    scope.toolResults = []
    scope.electronAPI.runtime.onToolResult((result) => scope.toolResults.push(result))
  })
  const outcome = (name: string) => page.evaluate((tool) => (window as unknown as Scope).toolResults.find((r) => r.name === tool), name)
  llm.scriptTurn(OPEN, [{ call: { name: 'desktop', args: { action: 'launch', target: 'calculator' } } }, { reply: 'Prontinho, tá aberta!' }])
  llm.scriptTurn(ERASE, [{ call: { name: 'clear_history', args: { confirm: true } } }, { reply: 'Então deixei tudo como estava.' }])

  const settings = await openIntegrations(page)
  const card = settings.getByTestId('bridge-telegram')
  await card.getByLabel('Token do bot').fill('1234:e2e-fake')
  await card.getByLabel(/^IDs/).fill(String(OWNER))
  const approvals = card.getByRole('switch', { name: 'Autorizar ações por aqui' })
  await expect(approvals, 'nobody can say yes from afar until the owner turns it on').toHaveAttribute('aria-checked', 'false')
  await card.getByRole('switch', { name: 'Ligar ponte' }).click()
  await approvals.click()
  await expect(approvals).toHaveAttribute('aria-checked', 'true')
  await card.screenshot({ path: artifactPath('telegram-approval-setting.png') })

  const { telegram } = llm
  const asked = (part: string): PhoneMessage | undefined => telegram.phone.find((message) => message.text.includes(part))
  const dialog = page.getByRole('dialog')

  telegram.say(OWNER, OPEN)
  await expect.poll(() => telegram.phone.map((message) => message.text).join(), { timeout: 60_000 }).toContain('Posso usar desktop')
  expect(asked('Posso usar desktop')?.text).toContain('calculator')
  await expect(dialog).toBeVisible()
  // A model's summary of the action, beside what will really run.
  await expect.poll(() => asked('Posso usar desktop')?.text, { timeout: 30_000 }).toContain('Abre o aplicativo')
  await page.screenshot({ path: artifactPath('telegram-approval-dialog.png') })
  const shown = asked('Posso usar desktop')?.text
  const allow = asked('Posso usar desktop')?.reply_markup?.inline_keyboard[0]?.[0]
  if (!allow) throw new Error('the request has no button')
  telegram.tap(OWNER + 1, allow)
  await page.waitForTimeout(3_000)
  expect(await outcome('desktop'), 'a tap by someone else answers nothing').toBeUndefined()
  telegram.tap(OWNER, allow)
  await expect.poll(async () => (await outcome('desktop'))?.success, { timeout: 30_000 }).toBe(true)
  await expect(dialog).toBeHidden()
  await expect.poll(() => asked('Você permitiu')?.reply_markup).toBeUndefined()
  await expect.poll(() => asked('Prontinho')?.chat_id, { timeout: 30_000 }).toBe(String(OWNER))

  telegram.say(OWNER, ERASE)
  await expect.poll(() => asked('Posso usar clear_history')?.text, { timeout: 60_000 }).toContain('Só dá para responder a este pedido no PC')
  expect(asked('Posso usar clear_history')?.reply_markup).toBeUndefined()
  await dialog.getByRole('button', { name: 'Negar', exact: true }).click()
  await expect.poll(async () => (await outcome('clear_history'))?.success, { timeout: 15_000 }).toBe(false)

  writeArtifact('telegram-approval', { shown, phone: telegram.phone.map((message) => message.text) })
})
