import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Community extensions (Ferramentas › MCP): an installed extension is listed with its pinned commit
// and server, a bad repository is refused inline, and "Remover" deletes the folder and its server.
// Installing from GitHub needs the network, so the installed state is seeded on disk exactly as
// `extensions/store.rs` writes it.
const MANIFEST = {
  schemaVersion: 1,
  id: 'juninmd.tts-edge',
  name: 'Edge TTS',
  version: '1.0.0',
  mikaApi: '^1.0.0',
  author: { name: 'juninmd' },
  license: 'MIT',
  repository: 'github:juninmd/mika-extensions//extensions/tts-edge',
  permissions: ['process:spawn'],
  contributions: [
    {
      id: 'tts-edge-server',
      type: 'mcp-server',
      title: 'Edge TTS',
      permissions: ['process:spawn'],
      transport: 'stdio',
      command: 'uv',
      args: ['run', 'python', 'server.py'],
    },
  ],
}
const SERVER = 'ext.juninmd.tts-edge.tts-edge-server'

type Runtime = {
  saveMcpServer(p: { name: string; spec: Record<string, unknown> }): Promise<{ ok: boolean }>
  getExtensions(): Promise<{ extensions: { id: string }[] }>
  getMcpServers(): Promise<{ servers: { name: string }[] }>
}
const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function openMcpSettings(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('MCP')
  await settings.keyboard.press('Enter')
  return settings
}

test('an installed extension is listed with its commit and removing it takes its server along', async ({ app, profile }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)

  const folder = join(profile.userDataDir, 'extensions', MANIFEST.id)
  mkdirSync(folder, { recursive: true })
  writeFileSync(join(folder, 'mika-extension.json'), JSON.stringify(MANIFEST))
  const sha = '0123456789abcdef0123456789abcdef01234567'
  const record = { source: 'juninmd/mika-extensions//extensions/tts-edge', sha, servers: [SERVER], installedAt: '2026-12-16T00:00:00Z' }
  writeFileSync(join(folder, '.mika-install.json'), JSON.stringify(record))
  const saved = await api.evaluate((r, name) => r.saveMcpServer({ name, spec: { command: 'uv', args: ['run'], enabled: false } }), SERVER)
  expect(saved.ok, JSON.stringify(saved)).toBe(true)

  const settings = await openMcpSettings(page)
  const section = settings.getByTestId('extensions-section')
  await section.scrollIntoViewIfNeeded()
  const installed = section.getByRole('list', { name: 'Extensões instaladas' })
  await expect(installed.getByText('Edge TTS')).toBeVisible()
  await expect(installed.getByText(`juninmd/mika-extensions//extensions/tts-edge@${sha.slice(0, 7)}`)).toBeVisible()

  await section.getByLabel('Repositório').fill('https://gitlab.com/alguem/coisa')
  await section.getByRole('button', { name: 'Ler manifesto' }).click()
  await expect(section.getByRole('alert')).toContainText('repositório inválido')
  await settings.screenshot({ path: artifactPath('community-extensions.png'), fullPage: true })

  await installed.getByRole('button', { name: 'Remover a extensão Edge TTS' }).click()
  await installed.getByRole('button', { name: 'Confirmar: Remover a extensão Edge TTS' }).click()
  await expect(section.getByText('Nenhuma extensão instalada')).toBeVisible({ timeout: 30_000 })
  const servers = (await api.evaluate((r) => r.getMcpServers())).servers.map((s) => s.name)
  expect(servers, 'the extension server leaves mcp.json with it').not.toContain(SERVER)
  await section.screenshot({ path: artifactPath('community-extensions-removed.png') })

  writeArtifact('community-extensions', { listedWithCommit: sha.slice(0, 7), badSourceRefused: true, removedServer: SERVER })
})
