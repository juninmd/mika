import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

type ShellApi = { electronAPI: { runtime: { getSettingsConfig(): Promise<{ config: { app?: { chatBubbles?: boolean } } }> } } }

const saved = (page: Page) =>
  page.evaluate(async () => (await (window as never as ShellApi).electronAPI.runtime.getSettingsConfig()).config.app?.chatBubbles)

const HIDE = 'Ocultar balões de conversa'
const SHOW = 'Exibir balões de conversa'

async function ask(page: Page, text: string) {
  const prompt = page.locator('textarea[name="prompt"]')
  if (!(await prompt.isVisible())) await clickDockButton(page, 'Chat (Ctrl+Space)')
  await prompt.fill(text)
  await page.keyboard.press('Enter')
}

test('the dock button hides the chat bubbles, keeps the choice and brings them back', async ({ app, llm }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  const copy = page.getByRole('button', { name: 'Copiar', exact: true })
  const answered = (text: string) => llm.requests.some((r) => JSON.stringify(r.body).includes(text))

  await ask(page, 'oi mika, tudo bem?')
  await expect(copy, 'her reply opens in a bubble').toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: artifactPath('chat-bubbles-on.png') })

  await clickDockButton(page, HIDE)
  await expect(copy, 'the open bubble leaves at once').toHaveCount(0)
  await expect.poll(() => saved(page)).toBe(false)

  await ask(page, 'me conta outra coisa')
  await expect.poll(() => answered('me conta outra coisa')).toBe(true)
  await clickDockButton(page, 'Histórico (Ctrl+Shift+H)')
  await expect(page.getByText('me conta outra coisa').first(), 'the turn is in the history').toBeVisible()
  await page.keyboard.press('Escape')
  await expect(copy).toHaveCount(0)
  await page.screenshot({ path: artifactPath('chat-bubbles-off.png') })

  // A reload re-reads the saved choice, as a restart does.
  await page.reload()
  await expect(page.getByRole('button', { name: SHOW })).toBeAttached({ timeout: 20_000 })

  await clickDockButton(page, SHOW)
  await expect.poll(() => saved(page)).toBe(true)
  await ask(page, 'voltei, me responde?')
  await expect(copy, 'bubbles are back').toBeVisible({ timeout: 20_000 })

  writeArtifact('chat-bubbles-toggle', { hiddenFromDock: true, keptAfterReload: true, shownAgain: true })
})
