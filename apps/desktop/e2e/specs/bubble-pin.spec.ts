import type { Locator } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

// A faded bubble can stay in the DOM at opacity 0, which `toBeVisible` still counts as visible.
const onScreen = (button: Locator) =>
  button.evaluateAll((els) => els.some((el) => el.checkVisibility({ opacityProperty: true })))

test('a pinned bubble outlives its reading time and fades again once released', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)

  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill('oi mika, tudo bem?')
  await page.keyboard.press('Enter')
  const pin = page.getByRole('button', { name: 'Fixar balão' })
  const unpin = page.getByRole('button', { name: 'Soltar balão' })
  await pin.click({ timeout: 20_000 })
  await expect(unpin).toBeVisible()
  await page.mouse.move(4, 4)
  await page.screenshot({ path: artifactPath('bubble-pinned.png') })

  // Longer than the reading time of a short reply (4 to 8 s), with the pointer away.
  await page.waitForTimeout(12_000)
  expect(await onScreen(unpin), 'still there after the reading time').toBe(true)

  await unpin.click()
  await page.mouse.move(4, 4)
  await expect.poll(() => onScreen(pin), { message: 'released, it fades', timeout: 15_000 }).toBe(false)
  writeArtifact('bubble-pin', { keptWhilePinned: true, fadedAfterRelease: true })
})
