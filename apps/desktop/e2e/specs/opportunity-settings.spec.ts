import { execFileSync } from 'node:child_process'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// The switches behind the Dec/2026 features are real settings fields (found by the palette), and the
// panic shortcut Ctrl+Shift+F9 pauses mic and screen: the health route the HUD reads on boot says so.
type Runtime = { getHealth(): Promise<{ sensesPaused?: boolean }> }
const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function openSettings(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  return settings
}

async function jumpTo(settings: Page, label: string) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(label)
  await settings.keyboard.press('Enter')
  const toggle = settings.getByRole('switch', { name: label })
  await expect(toggle).toBeVisible({ timeout: 15_000 })
  await toggle.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  return toggle
}

const pressPanic = () => execFileSync('xdotool', ['key', '--clearmodifiers', 'ctrl+shift+F9'])

test('the new switches are reachable and the panic shortcut pauses the senses', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)

  const settings = await openSettings(page)
  const adaptive = await jumpTo(settings, 'Fim de fala adaptativo')
  await expect(adaptive).toBeChecked()
  await settings.screenshot({ path: artifactPath('setting-adaptive-endpointing.png') })
  const lazy = await jumpTo(settings, 'Ferramentas sob demanda')
  await expect(lazy).toBeChecked()
  await settings.screenshot({ path: artifactPath('setting-lazy-tools.png') })
  await settings.close()

  expect((await api.evaluate((r) => r.getHealth())).sensesPaused).toBe(false)
  await page.bringToFront()
  pressPanic()
  await expect.poll(async () => (await api.evaluate((r) => r.getHealth())).sensesPaused, { timeout: 15_000 }).toBe(true)
  // Pausing is the user's choice: the capture that hits the paused backend must not raise an error toast.
  await page.waitForTimeout(4_000)
  await expect(page.getByText('mic paused')).toHaveCount(0)
  await page.screenshot({ path: artifactPath('panic-shortcut-paused.png') })
  pressPanic()
  await expect.poll(async () => (await api.evaluate((r) => r.getHealth())).sensesPaused, { timeout: 15_000 }).toBe(false)

  writeArtifact('opportunity-settings', { adaptiveEndpointingDefault: true, lazyToolsDefault: true, panicToggles: [true, false] })
})
