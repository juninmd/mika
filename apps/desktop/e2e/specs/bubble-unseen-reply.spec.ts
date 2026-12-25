import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

const HIDE = 'Ocultar balões de conversa'
const SHOW = 'Exibir balões de conversa'
const MARKED = `${SHOW} (resposta nova)`

// With bubbles hidden and the voice off, a typed question got an answer nothing on screen announced.
test('a reply that arrives with the bubbles hidden marks the dock button and opens from it', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)

  await clickDockButton(page, HIDE)
  await expect(page.getByRole('button', { name: SHOW, exact: true }), 'no mark before any reply').toBeAttached()

  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill('oi mika, tudo bem?')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: MARKED, exact: true })).toBeAttached({ timeout: 20_000 })
  await page.screenshot({ path: artifactPath('bubble-unseen-mark.png') })

  await clickDockButton(page, MARKED)
  await expect(page.getByRole('button', { name: 'Copiar', exact: true }), 'the missed reply opens').toBeVisible()
  await expect(page.getByRole('button', { name: HIDE, exact: true })).toBeAttached()
  await page.screenshot({ path: artifactPath('bubble-unseen-opened.png') })
  writeArtifact('bubble-unseen-reply', { markedWhileHidden: true, openedFromButton: true })
})
