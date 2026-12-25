import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test as base } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const FAKE_AGENT = join(__dirname, '../../src-tauri/src/modules/features/acp_provider/fake-agent.cjs')

// A PC with one ACP agent installed and no API key anywhere.
const test = base.extend({
  profile: async ({ profile }, use) => {
    const bin = join(profile.userDataDir, 'fake-bin')
    mkdirSync(bin, { recursive: true })
    writeFileSync(join(bin, 'gemini'), `#!/bin/sh\nexec node "${FAKE_AGENT}" chat\n`)
    chmodSync(join(bin, 'gemini'), 0o755)
    const path = process.env.PATH
    process.env.PATH = [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter)
    try {
      await use(profile)
    } finally {
      process.env.PATH = path
    }
  },
})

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

const llmConfig = (page: Page) =>
  page.evaluate(async () => {
    const { config } = await (window as unknown as Bridge).electronAPI.runtime.getSettingsConfig()
    return config.llm as Record<string, unknown>
  })

test('um agente ACP escolhido na tela responde a conversa e usa as tools da Mika', async ({ app }) => {
  test.skip(process.platform === 'win32', 'the fake CLI is a shell script')
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  const settings = await openLlmSettings(page)
  const card = settings.locator('button[aria-pressed]', { hasText: 'Agente ACP' }).first()
  await card.click()
  await expect.poll(async () => (await llmConfig(settings)).provider).toBe('acp')

  const details = settings.getByTestId('acp-provider-details')
  await details.getByRole('button', { name: /^Agente/ }).click()
  await settings.getByRole('option', { name: 'Gemini CLI' }).click()
  await expect.poll(async () => (await llmConfig(settings)).acpAgentId).toBe('gemini')

  const vision = details.getByRole('button', { name: /^Vision/ })
  await expect(vision).toBeVisible({ timeout: 30_000 })
  await vision.click()
  await expect.poll(async () => (await llmConfig(settings)).acpModel).toBe('vendor/vision')
  await expect(vision).toHaveAttribute('aria-pressed', 'true')
  await details.scrollIntoViewIfNeeded()
  await settings.screenshot({ path: artifactPath('acp-provider-settings.png') })

  const reply = await page.evaluate(async () => {
    const { runtime } = (window as unknown as Bridge).electronAPI
    // With the lazy catalog on, the agent would only be offered the entry tools.
    await runtime.saveSetting('llm.lazyTools', false)
    const ran: string[] = []
    const stop = runtime.onToolResult((result) => ran.push(result.name))
    const { content } = await runtime.sendChatMessage('como está a máquina?')
    stop()
    return { content, ran }
  })
  expect(reply.content).toContain('Respondi pelo agente com vendor/vision. Tool usada: true.')
  expect(reply.ran, "the tool ran in Mika's own turn loop, not inside the agent").toEqual(['get_system_info'])
  await page.screenshot({ path: artifactPath('acp-provider-chat.png') })

  const { provider, acpAgentId, acpModel } = await llmConfig(settings)
  writeArtifact('acp-provider', { provider, acpAgentId, acpModel, ...reply })
})

test('o assistente inicial só avança com um agente ACP escolhido', async ({ app }) => {
  test.skip(process.platform === 'win32', 'the fake CLI is a shell script')
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')

  const opened = page.context().waitForEvent('page')
  await page.evaluate(() =>
    (window as unknown as Bridge).electronAPI.runtime.saveSetting('setup.wizardCompleted', false),
  )
  const wizard = await opened
  const next = wizard.getByRole('button', { name: 'Continuar', exact: true })
  await expect(wizard.getByText('Etapa 1 de 8')).toBeVisible({ timeout: 20_000 })
  await next.click()
  await expect(wizard.getByText('Etapa 2 de 8')).toBeVisible()
  await next.click()
  await expect(wizard.getByText('Etapa 3 de 8')).toBeVisible()

  await wizard.getByText('Agente ACP', { exact: false }).first().click()
  await next.click()
  await expect(wizard.getByRole('alert').first()).toBeVisible()
  await expect(wizard.getByText('Etapa 3 de 8')).toBeVisible()

  const details = wizard.getByTestId('acp-provider-details')
  await details.getByRole('button', { name: /^Agente/ }).click()
  await wizard.getByRole('option', { name: 'Gemini CLI' }).click()
  await expect(wizard.getByRole('alert')).toHaveCount(0)
  const vision = details.getByRole('button', { name: 'Vision', exact: true })
  await vision.click({ timeout: 30_000 })
  await expect(vision).toHaveAttribute('aria-pressed', 'true')
  await details.scrollIntoViewIfNeeded()
  await wizard.screenshot({ path: artifactPath('acp-provider-wizard.png') })
  await next.click()
  await expect(wizard.getByText('Etapa 4 de 8')).toBeVisible()

  const { provider, acpAgentId, acpModel } = await llmConfig(page)
  expect({ provider, acpAgentId, acpModel }).toEqual({
    provider: 'acp',
    acpAgentId: 'gemini',
    acpModel: 'vendor/vision',
  })
  writeArtifact('acp-provider-wizard', { provider, acpAgentId, acpModel })
})
