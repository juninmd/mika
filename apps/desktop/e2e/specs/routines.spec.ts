import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Rotinas: create on the screen, see it listed with its next run, run it now and read the history,
// pause and resume, and watch a one-off fire by itself. Same `routine` tool the LLM calls.
type Runtime = {
  executeTool(name: string, args: Record<string, unknown>): Promise<{ success: boolean; data?: { routines?: Array<{ id: string; name: string; enabled: boolean; runCount: number }>; runs?: Array<{ origin: string; status: string }> } }>
}

// Tall viewport, scrolled to the top: the screen is two columns and the default window cuts it.
async function shot(page: Page, file: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 1200 })
  await page.evaluate(() => document.querySelectorAll('*').forEach((el) => { if (el.scrollTop) el.scrollTop = 0 }))
  await page.waitForTimeout(900)
  await page.screenshot({ path: artifactPath(file) })
}

test('routines are created, run, paused and fire on schedule from the Rotinas screen', async ({ app }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  const tool = (args: Record<string, unknown>) => api.evaluate((r, a) => r.executeTool('routine', a), args)

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Rotinas')
  await settings.keyboard.press('Enter')

  await expect(settings.getByText('Nenhuma rotina ainda.')).toBeVisible()
  await settings.getByRole('button', { name: 'Beber água' }).click()
  await settings.getByRole('button', { name: 'Criar rotina' }).click()
  const row = settings.getByRole('listitem').filter({ hasText: 'Beber água' })
  await expect(row).toContainText('A cada 2 h')
  await expect(row).toContainText('Próximo:')
  await shot(settings, 'routines-created.png')

  await row.getByRole('button', { name: /^Rodar agora/ }).click()
  await row.getByRole('button', { name: /^Histórico/ }).click()
  await expect(row.getByRole('list', { name: 'Histórico' }).getByRole('listitem')).toHaveCount(1, { timeout: 90_000 })
  await expect(row).toContainText('manual')
  await shot(settings, 'routines-history.png')

  const toggle = row.getByRole('switch')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'false')
  await expect(row).toContainText('Pausada')
  await shot(settings, 'routines-paused.png')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-checked', 'true')

  // A one-off the Mika could schedule from chat (same tool) fires on the clock, no click involved.
  const created = await tool({ action: 'create', name: 'Aviso único', prompt: 'Diga que o tempo passou.', kind: 'once', amount: 1, unit: 'minutes' })
  expect(created.success).toBe(true)
  await expect
    .poll(async () => (await tool({ action: 'list' })).data?.routines?.find((r) => r.name === 'Aviso único')?.runCount ?? 0, { timeout: 150_000, intervals: [5_000] })
    .toBe(1)
  const once = (await tool({ action: 'list' })).data?.routines?.find((r) => r.name === 'Aviso único')
  expect(once?.enabled, 'a finished one-off stays listed, not rescheduled').toBe(false)
  // The screen refreshes every 15 s on its own; no click needed to see the one-off turn into "Concluída".
  await expect(settings.getByRole('listitem').filter({ hasText: 'Aviso único' })).toContainText('Concluída', { timeout: 30_000 })
  await shot(settings, 'routines-fired.png')

  await row.getByRole('button', { name: /^Remover/ }).click()
  await settings.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(row).toHaveCount(0)
  writeArtifact('routines', { createdOnScreen: true, manualRunRecorded: true, pausedAndResumed: true, oneOffFiredOnSchedule: true, oneOffEnabledAfter: once?.enabled })
})
