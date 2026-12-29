import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { OPENROUTER_USAGE } from '../fixtures/fake-ollama-server'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// OpenRouter says in every answer how much of the prompt came from the cache and what it charged. The panel
// shows those numbers; a provider that says nothing about its cache gets a dash, not 0%.
// Her answer, and the unseen look at whether she promised something (`brain/promised-action.md`).
const REQUESTS_PER_ANSWER = 2

type Row = { surface: string; provider: string; interactions: number; totalCostUsd: number; cachedPromptTokens?: number }
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown>; getTokenUsage(): Promise<{ byRole?: Row[] }> }
type Bridge = { electronAPI: { runtime: Runtime } }

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])

const chatRow = (page: Page, provider: string) =>
  page.evaluate(async (name) => {
    const usage = await (window as unknown as Bridge).electronAPI.runtime.getTokenUsage()
    return usage.byRole?.find((row) => row.surface === 'chat' && row.provider === name)
  }, provider)

async function say(page: Page, text: string) {
  const composer = await openComposer(page)
  await composer.fill(text)
  await composer.press('Enter')
}

async function openLlmSettings(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Núcleo LLM')
  await settings.keyboard.press('Enter')
  return settings
}

test('the panel shows the cache and the charge the provider reports, and a dash where it reports none', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  await say(page, 'Oi! Quem é você?')
  await expect.poll(async () => (await chatRow(page, 'ollama'))?.interactions ?? 0, { timeout: 30_000 }).toBeGreaterThan(0)
  await waitForUiIdle(page)

  await save(page, 'apiKeys.openrouter', 'sk-or-v1-e2e-fake')
  await save(page, 'llm.provider', 'openrouter')
  await say(page, 'E agora?')
  await expect.poll(async () => (await chatRow(page, 'openrouter'))?.interactions ?? 0, { timeout: 30_000 }).toBeGreaterThan(0)
  const row = await chatRow(page, 'openrouter')
  expect(row?.totalCostUsd).toBeCloseTo(OPENROUTER_USAGE.cost * REQUESTS_PER_ANSWER * (row?.interactions ?? 0), 8)

  const settings = await openLlmSettings(page)
  const table = settings.getByTestId('token-usage-roles')
  await table.scrollIntoViewIfNeeded()
  const charged = table.locator('tr[data-role="chat"]', { hasText: 'openrouter' })
  await expect(charged).toContainText('50.0%')
  await expect(charged).toContainText(`$${row?.totalCostUsd.toFixed(4)}`)
  await expect(table.locator('tr[data-role="chat"]', { hasText: 'ollama' })).toContainText('—')
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('prompt-cache.png') })
  writeArtifact('prompt-cache', { cost: row?.totalCostUsd, cachedPromptTokens: row?.cachedPromptTokens, interactions: row?.interactions })
})
