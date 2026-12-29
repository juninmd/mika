import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

type Runtime = {
  getHealth(): Promise<{ sensesPaused?: boolean }>
  saveSetting(key: string, value: unknown): Promise<unknown>
}

const sensesPaused = (page: Page) =>
  page.evaluate(
    async () =>
      (await (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.getHealth()).sensesPaused,
  )

test('the HUD sense dots pause and resume mic+screen and ask about the screen', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await enableShellChrome(page)
  await page.evaluate(() =>
    (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.saveSetting('vision.enabled', true),
  )

  const orb = page.locator('button[data-presence]')
  await expect(orb).toBeVisible({ timeout: 60_000 })
  await orb.hover()
  const monitor = page.getByRole('status', { name: 'Monitor de sentidos da Mika' })
  await expect(monitor).toBeVisible({ timeout: 15_000 })
  const controls = page.getByRole('group', { name: 'Controles dos sentidos' })
  await expect(controls).toBeVisible()
  expect(await sensesPaused(page)).toBe(false)

  const ear = controls.getByRole('button', { name: /Escuta:.*Pausar sentidos \(mic e tela\)/ })
  await expect(ear).toBeVisible()
  await expect(ear).toHaveAttribute('aria-pressed', 'false')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('before-senses-bar.png') })

  await ear.click()
  await expect.poll(() => sensesPaused(page), { timeout: 15_000 }).toBe(true)
  const chip = page.getByTestId('senses-paused-chip')
  await expect(chip).toBeVisible()
  await expect(chip).toContainText('Sentidos pausados')
  await expect(monitor).toHaveAttribute('data-senses-paused', 'true')
  const pausedLabels = await controls.locator('[aria-label]').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') ?? ''))
  expect(pausedLabels).toHaveLength(5)
  for (const label of pausedLabels) expect(label, label).toContain('pausada')
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-senses-paused.png') })

  const resume = controls.getByRole('button', { name: /Escuta: pausada\. Retomar sentidos \(mic e tela\)/ })
  await expect(resume).toHaveAttribute('aria-pressed', 'true')
  await resume.click()
  await expect.poll(() => sensesPaused(page), { timeout: 15_000 }).toBe(false)
  await expect(chip).toBeHidden()
  await expect(monitor).toHaveAttribute('data-senses-paused', 'false')
  await orb.hover()
  await expect(controls.getByRole('button', { name: /Escuta:.*Pausar sentidos/ })).toBeVisible()
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-senses-resumed.png') })

  const eye = controls.getByRole('button', { name: /Visão:.*Perguntar sobre a tela/ })
  await expect(eye).toBeVisible()
  await eye.click()
  const dialog = page.getByTestId('screen-ask-dialog')
  await expect(dialog.getByRole('img', { name: /tela/i })).toBeVisible({ timeout: 60_000 })
  await waitForUiIdle(page)
  await page.screenshot({ path: artifactPath('after-senses-screen-ask.png') })
  await dialog.getByRole('button', { name: 'Fechar' }).click()
  await expect(dialog).toBeHidden()

  writeArtifact('senses-state', {
    before: false,
    afterToggle: true,
    afterResume: false,
    pausedChip: 'Sentidos pausados',
    dotsOffWhilePaused: pausedLabels.length,
    screenAskFromEye: true,
  })
})
