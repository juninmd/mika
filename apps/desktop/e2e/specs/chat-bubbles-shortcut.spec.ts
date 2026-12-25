import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

const HIDE = 'Ocultar balões de conversa'
const SHOW = 'Exibir balões de conversa'

test('Ctrl+Shift+B and the command palette flip the chat bubbles', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  const dock = (name: string) => page.locator('[data-dock-button]').and(page.getByRole('button', { name, exact: true }))

  await expect(dock(HIDE)).toBeAttached()
  await page.keyboard.press('Control+Shift+KeyB')
  await expect(dock(SHOW)).toBeAttached()
  await page.keyboard.press('Shift')
  await dock(SHOW).focus()
  await page.screenshot({ path: artifactPath('chat-bubbles-shortcut-legend.png') })

  await page.keyboard.press('Control+KeyK')
  await page.keyboard.type('balões')
  await expect(page.getByText(SHOW).last()).toBeVisible()
  await page.screenshot({ path: artifactPath('chat-bubbles-shortcut-palette.png') })
  await page.keyboard.press('Enter')
  await expect(dock(HIDE)).toBeAttached()
  writeArtifact('chat-bubbles-shortcut', { hiddenByShortcut: true, shownFromPalette: true })
})
