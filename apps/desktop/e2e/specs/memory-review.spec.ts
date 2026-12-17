import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Weekly memory review: facts learned in the last 7 days show up for review on the Memória screen;
// a wrong one can be deleted there, and "Está tudo certo" closes the review until something new is learned.
type Runtime = {
  executeTool(name: string, args: Record<string, unknown>): Promise<{ success: boolean }>
  getSettingsConfig(): Promise<{ config: { memory?: { reviewedAt?: number } } }>
}

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('facts learned this week are reviewed, fixed and accepted on the Memória screen', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  for (const fact of ['gosta de café sem açúcar', 'mora em Marte']) {
    const added = await api.evaluate((r, text) => r.executeTool('memory_console', { action: 'add_fact', fact: text }), fact)
    expect(added.success).toBe(true)
  }

  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Memória')
  await settings.keyboard.press('Enter')

  const review = settings.getByTestId('memory-review')
  await review.scrollIntoViewIfNeeded()
  await expect(review).toContainText('gosta de café sem açúcar')
  await expect(review).toContainText('mora em Marte')
  await expect(settings.getByText('Revisão da semana')).toBeVisible()
  await settings.screenshot({ path: artifactPath('memory-review.png') })

  // The wrong fact is deleted from the review itself.
  await review.getByRole('button', { name: /Apagar fato: mora em Marte/ }).click()
  await review.getByRole('button', { name: 'Apagar', exact: true }).click()
  await expect(review).not.toContainText('mora em Marte')
  await expect(review).toContainText('gosta de café sem açúcar')

  await settings.getByRole('button', { name: 'Está tudo certo' }).click()
  await expect(settings.getByTestId('memory-review')).toHaveCount(0)
  const reviewedAt = await api.evaluate(async (r) => (await r.getSettingsConfig()).config.memory?.reviewedAt ?? 0)
  expect(reviewedAt, 'accepting records when the review happened').toBeGreaterThan(0)
  // Accepted, not deleted: the fact stays in the regular list.
  await expect(settings.locator('p', { hasText: 'gosta de café sem açúcar' }).first()).toBeVisible()

  writeArtifact('memory-review', { reviewedAtRecorded: reviewedAt > 0, keptFact: 'gosta de café sem açúcar', deletedFact: 'mora em Marte' })
})
