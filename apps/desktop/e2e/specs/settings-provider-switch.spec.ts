import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// A model id belongs to its provider. Switching the provider of a role or of Vision used to keep the
// old model ("llava:7b" sent to OpenRouter), and the Vision "Comentário Proativo" slider was defined
// but never rendered, so its backend setting had no control.
type Config = { llm: Record<string, unknown>; vision: Record<string, unknown> }
type Runtime = { saveSetting(path: string, value: unknown): Promise<unknown>; getSettingsConfig(): Promise<{ config: Config }> }

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function openSettings(page: Page, search: string): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await goTo(settings, search)
  return settings
}

async function goTo(settings: Page, search: string) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(search)
  await settings.keyboard.press('Enter')
}

test('switching a provider clears the model that belonged to the old one', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  await api.evaluate(async (r) => {
    await r.saveSetting('llm.backgroundProvider', 'ollama')
    await r.saveSetting('llm.backgroundModel', 'qwen3.5:0.8b')
    await r.saveSetting('vision.enabled', true)
    await r.saveSetting('vision.provider', 'ollama')
    await r.saveSetting('vision.model', 'llava:7b')
  })
  const config = async () => (await api.evaluate((r) => r.getSettingsConfig())).config

  const settings = await openSettings(page, 'Núcleo LLM')
  const roles = settings.getByTestId('llm-roles-card')
  await roles.scrollIntoViewIfNeeded()
  // The first radio group of the card is the background role's provider.
  await roles.getByRole('radio', { name: 'Google AI' }).first().click()
  await expect.poll(async () => (await config()).llm.backgroundProvider).toBe('google')
  await expect.poll(async () => (await config()).llm.backgroundModel).toBe('')
  await expect(roles.getByRole('button', { name: 'Modelo do provedor (padrão)' }).first()).toHaveAttribute('aria-pressed', 'true')
  await settings.screenshot({ path: artifactPath('provider-switch-roles.png') })

  await goTo(settings, 'Visão')
  const proactive = settings.getByRole('slider', { name: /Comentário Proativo/ })
  await proactive.scrollIntoViewIfNeeded()
  await expect(proactive).toBeVisible()
  const before = Number((await config()).vision.proactiveCommentaryChance)
  await proactive.focus()
  await proactive.press('ArrowRight')
  await expect.poll(async () => Number((await config()).vision.proactiveCommentaryChance)).toBeCloseTo(before + 0.05, 5)
  await settings.screenshot({ path: artifactPath('provider-switch-vision-proactive.png') })

  const openRouter = settings.locator('button[aria-pressed]', { hasText: 'OpenRouter' }).first()
  await openRouter.scrollIntoViewIfNeeded()
  await openRouter.click()
  await expect.poll(async () => (await config()).vision.provider).toBe('openrouter')
  await expect.poll(async () => (await config()).vision.model).toBe('')
  await settings.screenshot({ path: artifactPath('provider-switch-vision.png') })

  // With no model of its own, Vision uses the LLM tab's: the catalog names it instead of "none selected".
  const chatModel = 'liquid/lfm2-vl-3b'
  await api.evaluate((r, model) => r.saveSetting('llm.openrouterModel', model), chatModel)
  const inherited = settings.getByText('Vem da aba LLM.')
  await inherited.scrollIntoViewIfNeeded()
  await expect(inherited).toBeVisible()
  await expect(inherited.locator('..')).toContainText(chatModel)
  await settings.screenshot({ path: artifactPath('vision-inherited-model.png') })
  await api.evaluate((r) => r.saveSetting('vision.model', 'qwen/qwen3-vl-8b-instruct'))
  await settings.getByRole('button', { name: 'Voltar ao modelo da aba LLM' }).click()
  await expect.poll(async () => (await config()).vision.model).toBe('')

  const final = await config()
  writeArtifact('provider-switch', {
    backgroundProvider: final.llm.backgroundProvider,
    backgroundModel: final.llm.backgroundModel,
    visionProvider: final.vision.provider,
    visionModel: final.vision.model,
    proactiveCommentaryChance: final.vision.proactiveCommentaryChance,
  })
})
