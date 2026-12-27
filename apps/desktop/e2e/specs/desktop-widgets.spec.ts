import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { systemVolume } from '../fixtures/desktop-probe'
import { expect, test } from '../fixtures/tauri-app'

// The cards on the desktop follow the conversation: what she is doing step by step, a message to
// review, a list with a button that answers for the user. On Linux links go to a fake `xdg-open` that
// only writes them down; elsewhere there is no such seam, so the click that would open WhatsApp is not
// made. Nothing is sent to anyone.
const catchesLinks = process.platform === 'linux'

type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  saveMcpServer(payload: { name: string; spec: Record<string, unknown> }): Promise<{ ok: boolean; error?: string }>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const systemPath = process.env.PATH
let openedLog = ''

test.beforeAll(() => {
  if (!catchesLinks) return
  const bin = mkdtempSync(join(tmpdir(), 'mika-e2e-open-'))
  openedLog = join(bin, 'opened.txt')
  writeFileSync(openedLog, '')
  writeFileSync(join(bin, 'xdg-open'), `#!/bin/sh\necho "$1" >> '${openedLog}'\n`)
  chmodSync(join(bin, 'xdg-open'), 0o755)
  process.env.PATH = `${bin}${delimiter}${systemPath}`
})

test.afterAll(() => {
  process.env.PATH = systemPath
})

const opened = () => (catchesLinks ? readFileSync(openedLog, 'utf8').trim().split('\n').filter(Boolean) : [])

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function widgetsWindow(main: Page): Promise<Page> {
  const find = () => main.context().pages().find((page) => page.url().endsWith('#/widgets'))
  await expect.poll(() => Boolean(find()), { timeout: 60_000, message: 'the window of the cards opened' }).toBe(true)
  const widgets = find() as Page
  // The host only knows the size the window was born with; the app grows it with its cards.
  await widgets.setViewportSize({ width: 360, height: 640 })
  return widgets
}

const shoot = (widgets: Page, name: string) => widgets.getByRole('main').screenshot({ path: artifactPath(`${name}.png`) })

test('the cards show each action, a message to review and an inbox that answers for the user', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)
  const dialog = page.getByRole('dialog')
  const allow = () => dialog.getByRole('button', { name: 'Permitir', exact: true }).click()

  await api.evaluate((r) => r.saveSetting('computer-use.enabled', true))
  await api.evaluate((r) => r.saveSetting('mcp.enabled', true))
  const server = join(__dirname, '..', 'fixtures', 'fake-mcp-inbox-server.mjs')
  const saved = await api.evaluate((r, script) => r.saveMcpServer({ name: 'e2e-inbox', spec: { command: 'node', args: [script] } }), server)
  expect(saved.ok, saved.error).toBe(true)

  // 1. Actions on the computer: each one is a step, waiting while the approval dialog is open.
  await say('abre a calculadora, abaixa o volume e abre o example.com')
  const widgets = await widgetsWindow(page)
  const activity = widgets.locator('[data-widget="activity"]')
  await expect(activity).toContainText('Abrindo calculadora')
  await expect(activity).toContainText('Esperando sua permissão')
  await shoot(widgets, 'desktop-widgets-1-waiting')
  await allow()
  await expect(activity).toContainText('Baixando o volume')
  await expect(activity).toContainText('example.com')
  if (await dialog.isVisible()) await allow()
  // Without a sound output the volume cannot change, and the card has to say so.
  const hasSound = systemVolume() !== null
  await expect(activity.getByText('Pronto', { exact: true })).toHaveCount(hasSound ? 3 : 2, { timeout: 30_000 })
  await expect(activity.getByText('Não deu certo')).toHaveCount(hasSound ? 0 : 1)
  await shoot(widgets, 'desktop-widgets-2-done')
  const steps = await activity.innerText()
  if (catchesLinks) expect(opened(), 'the site went to the browser once').toEqual(['https://example.com/'])

  // It leaves by itself.
  await expect(activity).toBeHidden({ timeout: 15_000 })

  // 2. A message: the user edits it, and only their click opens WhatsApp, with what they wrote.
  await say('manda um WhatsApp pro número de teste dizendo que chego em 10 minutos')
  const draft = widgets.locator('[data-widget="whatsapp"]')
  await expect(draft.getByLabel('Mensagem')).toHaveValue('Chego em 10 minutos!', { timeout: 60_000 })
  const before = opened().length
  await draft.getByLabel('Mensagem').fill('Chego em 20 minutos & levo o café')
  if (catchesLinks) {
    expect(before, 'only the site of the first request: nothing opens before the click').toBe(1)
    await draft.getByRole('button', { name: 'Abrir no WhatsApp' }).click()
    await expect.poll(opened).toHaveLength(2)
    const whatsapp = new URL(opened()[1] as string)
    expect(whatsapp.origin + whatsapp.pathname).toBe('https://wa.me/5511900000000')
    expect(whatsapp.searchParams.get('text')).toBe('Chego em 20 minutos & levo o café')
  }
  await shoot(widgets, 'desktop-widgets-3-whatsapp')
  await draft.getByRole('button', { name: 'Fechar cartão' }).click()
  await expect(draft).toBeHidden()

  // 3. The inbox: a connector's tool, then a card the model composed in A2UI.
  await say('veja meus e-mails')
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await allow()
  const inbox = widgets.locator('[data-widget="inbox"]')
  await expect(inbox).toContainText('Reunião amanhã às 10h', { timeout: 60_000 })
  await expect(inbox).toContainText('contas@example.com')
  await inbox.getByText('Leve', { exact: true }).click()
  await shoot(widgets, 'desktop-widgets-4-inbox')
  const sent = llm.requests.length
  await inbox.getByRole('button', { name: 'Responder Ana' }).click()
  const answer = () => JSON.stringify(llm.requests.slice(sent))
  await expect.poll(answer, { message: 'the click reaches the model as a message of the user' }).toContain('Responde a Ana')
  expect(answer(), 'with what was chosen on the card').toContain('leve')

  writeArtifact('desktop-widgets', { steps: steps.split('\n'), opened: opened(), cardReplyReachedTheModel: true })
})
