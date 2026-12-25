import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

// With the mic open the faded bubble stays mounted, and Tab used to land on its invisible buttons.
test('a faded bubble leaves the keyboard order', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)

  await clickDockButton(page, 'Chat (Ctrl+Space)')
  await page.locator('textarea[name="prompt"]').fill('oi mika, tudo bem?')
  await page.keyboard.press('Enter')
  const copy = page.getByTitle('Copiar', { exact: true })
  await expect(copy).toBeVisible({ timeout: 20_000 })
  await page.screenshot({ path: artifactPath('bubble-hidden-focus-shown.png') })

  await page.mouse.move(4, 4)
  await expect
    .poll(() => copy.evaluateAll((els) => els.some((el) => el.checkVisibility({ opacityProperty: true }))), { timeout: 20_000 })
    .toBe(false)
  const focused = await copy.evaluateAll((els) =>
    els.some((el) => {
      ;(el as HTMLElement).focus()
      return document.activeElement === el
    }),
  )
  expect(focused, 'its buttons do not take focus').toBe(false)
  await page.screenshot({ path: artifactPath('bubble-hidden-focus-faded.png') })
  writeArtifact('bubble-hidden-focus', { focusableWhileFaded: focused })
})
