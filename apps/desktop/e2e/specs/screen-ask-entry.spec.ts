import type { Locator, Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: { runtime: { saveSetting(key: string, value: unknown): Promise<unknown> } } }

async function askAboutCrop(page: Page, dialog: Locator, llm: { requests: Array<{ body: unknown }> }) {
  const canvas = dialog.getByTestId('screen-ask-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas sem caixa')
  await page.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.1)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.8, box.y + box.height * 0.8, { steps: 4 })
  await page.mouse.up()
  await dialog.getByRole('button', { name: 'Tarjar' }).click()
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.3, { steps: 4 })
  await page.mouse.up()

  const before = llm.requests.length
  await dialog.getByRole('textbox', { name: 'O que você quer saber sobre isso?' }).fill('o que é esse botão?')
  await dialog.getByRole('button', { name: 'Perguntar' }).click()
  const answer = dialog.getByTestId('screen-ask-answer')
  await expect(answer).not.toBeEmpty({ timeout: 90_000 })
  const sent = JSON.stringify(llm.requests.slice(before).map((r) => r.body))
  expect(sent, 'the crop goes to the vision model as an image').toContain('images')
}

async function expectDialogAndClose(page: Page): Promise<void> {
  const dialog = page.getByTestId('screen-ask-dialog')
  await expect(dialog.getByRole('img', { name: /tela/i })).toBeVisible({ timeout: 60_000 })
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  await expect(dialog).toBeHidden()
}

test('"Perguntar sobre a tela" is reachable from the palette, context menu and neural wheel', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.saveSetting('vision.enabled', true),
  )

  // Palette: visible entry with the real shortcut hint; opens the crop dialog and answers about the region.
  await page.keyboard.press('Control+k')
  const palette = page.getByRole('dialog', { name: 'Paleta de comandos' })
  await expect(palette).toBeVisible()
  const paletteEntry = palette.getByRole('button', { name: /Perguntar sobre a tela/ })
  await expect(paletteEntry).toBeVisible({ timeout: 15_000 })
  await expect(paletteEntry).toContainText('Ctrl+Shift+A')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-screen-ask-palette.png') })
  await paletteEntry.click()

  const dialog = page.getByTestId('screen-ask-dialog')
  await expect(dialog.getByRole('img', { name: /tela/i })).toBeVisible({ timeout: 60_000 })
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-screen-ask-dialog.png') })
  await askAboutCrop(page, dialog, llm)
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  await expect(dialog).toBeHidden()

  // Context menu.
  await page.locator('#root > div').first().dispatchEvent('contextmenu', { clientX: 220, clientY: 220 })
  const menu = page.locator('[role="menu"]')
  await expect(menu).toBeVisible()
  const menuEntry = menu.getByRole('menuitem', { name: /Perguntar à tela/ })
  await expect(menuEntry).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-screen-ask-menu.png') })
  await menuEntry.click()
  await expectDialogAndClose(page)

  // Neural wheel.
  await page.keyboard.press('Control+Shift+Space')
  const wheelEntry = page.getByTestId('neural-wheel-item-screen-ask')
  await expect(wheelEntry).toBeVisible()
  await wheelEntry.hover()
  await expect(page.getByText('Recortar e tarjar').first()).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-screen-ask-wheel.png') })
  await wheelEntry.click({ force: true })
  await expectDialogAndClose(page)

  writeArtifact('screen-ask-entry', {
    palette: true,
    shortcutHint: 'Ctrl+Shift+A',
    contextMenu: true,
    wheel: true,
    cropped: true,
    redactions: 1,
    answered: true,
  })
})
