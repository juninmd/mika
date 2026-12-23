import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test as base } from '../fixtures/tauri-app'

type Bridge = Window & { electronAPI: ElectronShellApi }

const FAKE_AGENT = join(__dirname, '..', 'fixtures', 'fake-acp-agent.mjs')
const SCRIPTS = {
  // The real CLI: it does not speak ACP and dies on `--acp`.
  claude: `#!/bin/sh\necho "error: unknown option '--acp'" >&2\nexit 1\n`,
  'claude-agent-acp': `#!/bin/sh\nexec node "${FAKE_AGENT}"\n`,
  gemini: `#!/bin/sh\n[ "$1" = "--acp" ] && exec node "${FAKE_AGENT}"\nexit 1\n`,
}

// A PC with Claude Code (plus its adapter) and Gemini CLI installed, and the broken entry users ended
// up with by typing `claude --acp` by hand, already customized.
const test = base.extend({
  profile: async ({ profile }, use) => {
    const bin = join(profile.userDataDir, 'fake-bin')
    mkdirSync(bin, { recursive: true })
    for (const [name, script] of Object.entries(SCRIPTS)) {
      writeFileSync(join(bin, name), script)
      chmodSync(join(bin, name), 0o755)
    }
    const broken = { id: 'claude', name: 'claude', command: 'claude', args: ['--acp'], timeoutSeconds: 600 }
    writeFileSync(join(profile.userDataDir, 'integrations.json'), JSON.stringify({ acpAgents: [broken] }))
    const path = process.env.PATH
    process.env.PATH = [bin, dirname(process.execPath), '/usr/bin', '/bin'].join(delimiter)
    try {
      await use(profile)
    } finally {
      process.env.PATH = path
    }
  },
})

const view = (page: Page) =>
  page.evaluate(() => (window as unknown as Bridge).electronAPI.runtime.integrations({ action: 'get' }))

async function openIntegrations(page: Page): Promise<Page> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Integrações')
  await settings.keyboard.press('Enter')
  await expect(settings.getByTestId('integrations-agents')).toBeVisible({ timeout: 30_000 })
  return settings
}

test('agentes instalados aparecem configurados, o quebrado é consertado e os parâmetros são editáveis', async ({ app }) => {
  test.skip(process.platform === 'win32', 'the fake CLIs are shell scripts')
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  // Boot already did it, before any settings screen is open.
  await expect.poll(async () => (await view(page)).acpAgents.map((agent) => agent.id)).toContain('gemini')

  const settings = await openIntegrations(page)
  const section = settings.getByTestId('integrations-agents')
  await section.scrollIntoViewIfNeeded()
  await expect(section.getByRole('status').first()).toContainText('Claude Code')
  const claude = settings.getByTestId('agent-card-claude')
  await expect(claude.locator('code').first()).toHaveText('claude-agent-acp')
  await section.screenshot({ path: artifactPath('agent-detection-list.png') })

  await claude.getByRole('button', { name: 'Testar' }).click()
  await expect(claude.getByTestId('agent-probe-result')).toContainText('Fake ACP', { timeout: 30_000 })
  await claude.getByRole('button', { name: 'Personalizar' }).click()
  await expect(claude.getByLabel('Tempo limite (segundos)'), 'the repair keeps user parameters').toHaveValue('600')
  await claude.getByRole('button', { name: /Modelo padrão/ }).click()
  await settings.getByRole('option', { name: 'Opus' }).click()
  await claude.getByRole('button', { name: 'Salvar' }).click()
  await expect.poll(async () => (await view(settings)).acpAgents[0]?.defaultModel).toBe('opus')
  await claude.screenshot({ path: artifactPath('agent-detection-customize.png') })

  const gemini = settings.getByTestId('agent-card-gemini')
  await gemini.getByRole('button', { name: 'Remover agente' }).click()
  await expect(gemini).toHaveCount(0)
  await section.getByRole('button', { name: 'Detectar de novo' }).click()
  await expect(section.getByRole('button', { name: 'Detectar de novo' })).toBeEnabled()
  await expect(gemini, 'a removed agent does not come back by itself').toHaveCount(0)
  await expect(section.getByTestId('agents-detection').getByText('Gemini CLI', { exact: true })).toBeVisible()

  const { acpAgents } = await view(settings)
  expect(acpAgents.map((agent) => agent.id)).not.toContain('gemini')
  const [first] = acpAgents
  writeArtifact('agent-detection', { command: first?.command, model: first?.defaultModel, timeout: first?.timeoutSeconds })
})
