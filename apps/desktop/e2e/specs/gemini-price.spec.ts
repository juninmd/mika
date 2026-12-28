import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { NEW_GEMINI } from '../fixtures/fake-ollama-server'
import { waitForUiIdle } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'

// Google reports neither price nor how a Gemini thinks. Both come from the public list: the copy inside
// the app for known models, and the one fetched while it runs for a model released later.
type Usage = { pricesListedAt?: number; byRole?: { surface: string; provider: string; model: string; totalCostUsd: number; unknownCostTurns: number }[] }
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown>; getTokenUsage(): Promise<Usage> }
type Bridge = { electronAPI: { runtime: Runtime } }

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])

const getUsage = (page: Page) => page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.getTokenUsage())

const chatRow = async (page: Page, model: string) => {
  const usage = await getUsage(page)
  return usage.byRole?.find((row) => row.surface === 'chat' && row.model === model)
}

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

test('a Gemini turn has a price and the thinking its model takes, also when the model is newer than the app', async ({ app, llm }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const started = Date.now()
  await save(page, 'llm.provider', 'google')
  await save(page, 'apiKeys.googleAI', 'chave-de-teste-nunca-real')
  await save(page, 'llm.googleModel', 'gemini-3.8-flash')

  await say(page, 'Oi! Quem é você?')
  await expect.poll(async () => (await chatRow(page, 'gemini-3.8-flash'))?.totalCostUsd ?? 0, { timeout: 30_000 }).toBeGreaterThan(0)
  await expect.poll(() => llm.requests.filter((request) => request.path === '/api.json').length, { timeout: 30_000 }).toBe(1)

  await expect.poll(async () => (await getUsage(page)).pricesListedAt ?? 0, { timeout: 30_000, message: 'the fetched list is in use' }).toBeGreaterThan(started)

  await save(page, 'llm.googleModel', NEW_GEMINI)
  await waitForUiIdle(page)
  await say(page, 'E agora?')
  await expect.poll(async () => (await chatRow(page, NEW_GEMINI))?.totalCostUsd ?? 0, { timeout: 30_000 }).toBeCloseTo(0.054, 6)
  const row = await chatRow(page, NEW_GEMINI)
  expect(row?.unknownCostTurns).toBe(0)

  const asked = (model: string) =>
    llm.requests.find((request) => request.path === `/v1beta/models/${model}:streamGenerateContent`)?.body as {
      generationConfig?: { thinkingConfig?: unknown }
    }
  expect(asked('gemini-3.8-flash').generationConfig?.thinkingConfig).toEqual({ thinkingLevel: 'low' })
  expect(asked(NEW_GEMINI).generationConfig?.thinkingConfig).toEqual({ thinkingLevel: 'low' })

  const settings = await openLlmSettings(page)
  const note = settings.getByTestId('list-price')
  await note.scrollIntoViewIfNeeded()
  await expect(note).toContainText('models.dev')
  await expect(settings.getByTestId('token-usage-roles')).toContainText(NEW_GEMINI)
  await waitForUiIdle(settings)
  await settings.screenshot({ path: artifactPath('gemini-price.png') })
  writeArtifact('gemini-price', { cost: row?.totalCostUsd, listFetchedOnce: true, thinking: 'low' })
})
