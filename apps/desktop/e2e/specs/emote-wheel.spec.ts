import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { expect, test } from '../fixtures/tauri-app'

// Emote wheel (B, like Fortnite's): picking a slice has to move the real avatar, every time it is picked.
const pose = (page: Page) => page.evaluate(() => window.__mikaVrm!.readArmRotations())
const wheel = (page: Page) => page.getByTestId('emote-wheel')

/** Palms up is the signature of six-seven: no other pose twists both forearms this far. */
const palmsUp = async (page: Page) => {
  const { leftLowerArmX, rightLowerArmX } = await pose(page)
  return Math.max(leftLowerArmX, rightLowerArmX) < -1.2
}

test('emote wheel plays six-seven on the avatar, again and again, from every way in', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)
  await enableShellChrome(page)
  await page.evaluate(() => window.__mikaVrm!.setIdleEnabled(false))

  // Tap B, click the slice.
  await page.keyboard.press('b')
  await expect(wheel(page)).toBeVisible()
  await page.getByTestId('emote-six-seven').hover()
  await page.waitForTimeout(400)
  await page.screenshot({ path: artifactPath('emote-wheel-dances.png') })
  await page.getByTestId('emote-six-seven').click()
  await expect(wheel(page)).toBeHidden()
  await expect.poll(() => palmsUp(page), { timeout: 15_000 }).toBe(true)
  await page.screenshot({ path: artifactPath('emote-wheel-six-seven.png') })
  await expect.poll(() => palmsUp(page), { timeout: 30_000 }).toBe(false)

  // Same emote twice in a row, now from the neural wheel and with the number key.
  await page.keyboard.press('Control+Shift+Space')
  await page.getByTestId('neural-wheel-item-emotes').click({ force: true })
  await expect(wheel(page)).toBeVisible()
  await page.keyboard.press('1')
  await expect.poll(() => palmsUp(page), { timeout: 15_000 }).toBe(true)

  // Hold B, aim, let go: robot (4th slice) locks both upper arms out to the sides.
  await page.keyboard.down('b')
  await expect(wheel(page)).toBeVisible()
  await page.waitForTimeout(300)
  await page.getByTestId('emote-robot').hover()
  await page.keyboard.up('b')
  await expect(wheel(page)).toBeHidden()
  await expect.poll(async () => Math.abs((await pose(page)).leftUpperArm), { timeout: 15_000 }).toBeLessThan(0.4)

  // Second page.
  await page.keyboard.press('b')
  await page.keyboard.press('e')
  await expect(page.getByTestId('emote-heart')).toBeVisible()
  await page.waitForTimeout(400)
  await page.screenshot({ path: artifactPath('emote-wheel-gestures.png') })
  await page.keyboard.press('Escape')
  await expect(wheel(page)).toBeHidden()

  writeArtifact('emote-wheel', { clickedSlice: true, replayedFromNeuralWheel: true, playedOnKeyRelease: true, pages: 2 })
})
