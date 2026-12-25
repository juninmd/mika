import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { ELEVENLABS_TEST_KEY } from '../fixtures/fake-elevenlabs'
import { expect, test } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

// Vision and Decision tabs reuse the LLM tab's OpenRouter catalog and say which model is active;
// the TTS tab highlights the voice that is speaking.
// The reported case: OpenRouter declares image input for it and Mika ignored it.
const VISION_MODEL = 'deepseek/deepseek-v4.1-flash'
const VISION_MODEL_NAME = 'DeepSeek: DeepSeek V4.1 Flash'
const TEXT_ONLY_MODEL = 'meta-llama/llama-3.3-70b-instruct'
const DECISION_MODEL = 'liquid/lfm2-vl-3b'

const save = (page: Page, path: string, value: unknown) =>
  page.evaluate(([p, v]) => (window as unknown as Bridge).electronAPI.runtime.saveSetting(p as string, v), [path, value])

async function openTab(settings: Page, query: string) {
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill(query)
  await settings.keyboard.press('Enter')
}

test('Visão e Decisão usam o catálogo OpenRouter e mostram o modelo ativo; TTS destaca a voz ativa', async ({ app }) => {
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await save(page, 'apiKeys.openrouter', 'sk-or-v1-e2e-fake')
  await save(page, 'llm.provider', 'openrouter')
  await save(page, 'vision.enabled', true)
  await save(page, 'vision.provider', 'openrouter')
  await save(page, 'vision.model', VISION_MODEL)
  await save(page, 'vision.decisionProvider', 'openrouter')
  await save(page, 'vision.decisionOpenrouterModel', DECISION_MODEL)
  await save(page, 'voice.ttsProvider', 'supertonic')
  await save(page, 'voice.supertonicVoice', 'F3')

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')

  await openTab(settings, 'Visão')
  await expect(settings.getByText('Modelo ativo').first()).toBeVisible()
  const visionCatalog = settings.getByRole('heading', { level: 3, name: 'OpenRouter', exact: true })
  await expect(visionCatalog).toBeVisible()
  await expect(settings.getByText(VISION_MODEL_NAME, { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  // Text-only and Batch API models never reach the vision list.
  await expect(settings.getByText('Meta: Llama 3.3 70B Instruct')).toHaveCount(0)
  await expect(settings.getByText(`${VISION_MODEL_NAME} (batch)`)).toHaveCount(0)
  await expect(settings.getByText(VISION_MODEL).first()).toBeVisible()

  // Each card says what the model declares, and the chip filters by it.
  const card = (name: string) => settings.getByRole('button').filter({ hasText: name })
  await expect(card(VISION_MODEL)).toContainText('raciocínio')
  await expect(card('google/gemini-3.8-flash')).toContainText('sempre raciocina')
  await expect(card(DECISION_MODEL)).not.toContainText('racioc')
  const reasoningChip = settings.getByRole('button', { name: 'Raciocínio', exact: true })
  await reasoningChip.click()
  await expect(reasoningChip).toHaveAttribute('aria-pressed', 'true')
  await expect(card(DECISION_MODEL)).toHaveCount(0)
  await expect(card(VISION_MODEL)).toHaveCount(1)
  await reasoningChip.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('vision-catalog-reasoning-filter.png') })
  await reasoningChip.click()

  await settings.getByRole('main').evaluate((el) => el.scrollTo(0, 0)).catch(() => {})
  await settings.screenshot({ path: artifactPath('vision-active-model.png') })
  await visionCatalog.scrollIntoViewIfNeeded()
  await settings.getByText('Modelo ativo').last().scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('vision-openrouter-catalog.png') })

  // Vision that follows a text-only chat model captures the screen and never sees it: say so.
  const textOnlyNotice = settings.getByRole('alert').filter({ hasText: `${TEXT_ONLY_MODEL} não lê imagens` })
  await expect(textOnlyNotice).toHaveCount(0)
  await save(page, 'llm.openrouterModel', TEXT_ONLY_MODEL)
  await save(page, 'vision.provider', 'default')
  await save(page, 'vision.model', '')
  await expect(textOnlyNotice).toBeVisible({ timeout: 20_000 })
  await textOnlyNotice.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('vision-text-only-model.png') })
  await save(page, 'llm.openrouterModel', VISION_MODEL)
  await expect(textOnlyNotice).toHaveCount(0)

  await openTab(settings, 'Decisão')
  await save(page, 'vision.decisionOpenrouterModel', TEXT_ONLY_MODEL)
  await expect(textOnlyNotice).toBeVisible({ timeout: 20_000 })
  await settings.screenshot({ path: artifactPath('decision-text-only-model.png') })
  await save(page, 'vision.decisionOpenrouterModel', DECISION_MODEL)
  await expect(textOnlyNotice).toHaveCount(0)

  await expect(settings.getByText(`Modelo ativo: ${DECISION_MODEL}`)).toBeVisible()
  await expect(settings.getByText('LiquidAI: LFM2 VL 3B').first()).toBeVisible({ timeout: 20_000 })
  // Offered by what each model declares, not by its name; the chip lets the user see the rest.
  await expect(settings.getByText(VISION_MODEL_NAME, { exact: true }).first()).toBeVisible()
  await expect(settings.getByRole('button', { name: 'Só decisão' })).toBeVisible()
  await expect(settings.getByText('Meta: Llama 3.3 70B Instruct')).toHaveCount(0)
  // Forced to think before answering, so it cannot decide on a live frame.
  await expect(settings.getByText('Google: Gemini 3.8 Flash', { exact: true })).toHaveCount(0)
  await settings.screenshot({ path: artifactPath('decision-openrouter-active-model.png') })
  await settings.getByText('LiquidAI: LFM2 VL 3B').first().scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('decision-catalog-filtered.png') })

  await openTab(settings, 'Fala')
  const active = settings.getByTestId('tts-active-voice')
  await expect(active).toContainText('Voz ativa')
  await expect(active).toContainText('F3')
  await settings.screenshot({ path: artifactPath('tts-active-voice.png') })

  await save(page, 'apiKeys.elevenLabs', ELEVENLABS_TEST_KEY)
  await save(page, 'voice.elevenLabsVoiceId', 'voz-bento')
  await save(page, 'voice.ttsProvider', 'elevenlabs')
  await expect(settings.getByRole('option', { selected: true }).getByText('Ativa')).toBeVisible({ timeout: 20_000 })
  await expect(settings.getByTestId('tts-active-voice')).toContainText('Bento')
  await settings.screenshot({ path: artifactPath('tts-active-voice-elevenlabs.png') })
  await settings.getByRole('listbox').scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('tts-elevenlabs-picker.png') })

  writeArtifact('model-screens', {
    visionModel: VISION_MODEL,
    decisionModel: DECISION_MODEL,
    warnedTextOnlyModel: TEXT_ONLY_MODEL,
    ttsActiveVoice: 'F3',
  })
})
