import { execFileSync } from 'node:child_process'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Health = { speechMutedUntilMs?: number }
const speechMutedUntil = (page: Page) =>
  page.evaluate(async () => {
    const runtime = (window as unknown as { electronAPI: { runtime: { getHealth(): Promise<Health> } } }).electronAPI.runtime
    return (await runtime.getHealth()).speechMutedUntilMs ?? 0
  })
const pressAnywhere = (keys: string) => execFileSync('xdotool', ['key', '--clearmodifiers', keys])

test('the 15-minute speech mute shows a live countdown and unmutes in one click', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  const orb = page.locator('button[data-presence]')
  await expect(orb).toBeVisible({ timeout: 60_000 })

  pressAnywhere('ctrl+shift+s')
  await expect.poll(() => speechMutedUntil(page), { timeout: 15_000 }).toBeGreaterThan(Date.now())

  await orb.hover()
  const senses = page.getByRole('status', { name: 'Monitor de sentidos da Mika' })
  await expect(senses).toBeVisible({ timeout: 15_000 })
  const unmute = page.getByRole('button', { name: /Voz: silenciada · \d{2}:\d{2}.*Reativar voz/ })
  await expect(unmute).toBeVisible()
  await unmute.hover()
  const tooltip = page.getByRole('tooltip')
  await expect(tooltip).toContainText(/Voz: silenciada · \d{2}:\d{2}/)
  await expect(tooltip).toContainText('Reativar voz')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-speech-mute-hud.png') })

  await unmute.click()
  await expect.poll(() => speechMutedUntil(page), { timeout: 15_000 }).toBe(0)
  await expect(page.getByRole('button', { name: /Reativar voz/ })).toHaveCount(0)
  await orb.hover()
  const speakDot = page.locator('[role="status"][aria-label="Voz: silenciosa"]')
  await expect(speakDot).toBeVisible()
  await speakDot.hover()
  await expect(page.getByRole('tooltip')).toContainText('Voz: silenciosa')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-speech-mute-unmuted.png') })

  // The neural wheel reflects the real mute state and offers one-click unmute too.
  pressAnywhere('ctrl+shift+s')
  await expect.poll(() => speechMutedUntil(page), { timeout: 15_000 }).toBeGreaterThan(Date.now())
  await page.keyboard.press('Control+Shift+Space')
  const wheelMute = page.getByTestId('neural-wheel-item-mute')
  await expect(wheelMute).toBeVisible()
  await expect(wheelMute).toHaveAttribute('aria-label', 'Reativar voz')
  await wheelMute.hover()
  await expect(page.getByText(/Silenciada · \d{2}:\d{2}/).first()).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-speech-mute-wheel.png') })
  await wheelMute.click({ force: true })
  await expect.poll(() => speechMutedUntil(page), { timeout: 15_000 }).toBe(0)

  writeArtifact('speech-mute-hud', {
    muted: true,
    countdownShown: true,
    hudUnmuted: true,
    wheelReflectsMute: true,
    wheelUnmuted: true,
  })
})
