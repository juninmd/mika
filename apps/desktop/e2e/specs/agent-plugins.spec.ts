import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openComposer } from '../fixtures/composer'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Agent Plugins (https://agent-plugins.org): real 1.1.0 and 1.0.0 packages, installed from a folder on
// the settings screen, change a real conversation: skill, MCP server and the five 1.1.0 hooks.
type Runtime = {
  sendChatMessage(text: string): Promise<{ content: string; role: string }>
  saveSetting(path: string, value: unknown): Promise<unknown>
  getAgentPlugins(): Promise<{ plugins: { name: string; plugin: { servers: { status: string; error?: string }[] } }[] }>
}
type HookInput = { hook_event_name: string; session_id: string } & Record<string, unknown>

const PACKAGES = join(__dirname, '..', 'fixtures', 'agent-plugins')
const NAME = 'treinador-de-chefes'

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

test('plugins 1.0 and 1.1 install from a folder and take part in the conversation', async ({ app, llm, profile }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  await api.evaluate((r) => r.saveSetting('mcp.enabled', true))
  await api.evaluate((r) => r.saveSetting('brain.permissionMode', 'yolo'))
  await api.evaluate((r) => r.saveSetting('llm.lazyTools', false))

  // -- install: the screen shows every command before anything is copied into place ------------------
  const settings = await openMcpSettings(page)
  const section = settings.getByTestId('agent-plugins-section')
  await section.scrollIntoViewIfNeeded()
  const source = section.getByLabel('Pasta ou repositório')
  const preview = section.getByTestId('agent-plugin-preview')

  const broken = join(profile.userDataDir, 'pacote-quebrado')
  mkdirSync(broken, { recursive: true })
  writeFileSync(join(broken, 'plugin.json'), '{ "name": "sem versão" }')
  await source.fill(broken)
  await section.getByRole('button', { name: 'Ver plugin', exact: true }).click()
  await expect(section.getByRole('alert')).toBeVisible()
  await expect(preview).toBeHidden()

  await source.fill(join(PACKAGES, 'treinador'))
  await section.getByRole('button', { name: 'Ver plugin', exact: true }).click()
  await expect(preview.getByText('Agent Plugins 1.1.0')).toBeVisible()
  await expect(preview.getByText('node ./server.mjs')).toBeVisible()
  await expect(preview.getByRole('list', { name: 'Ações automáticas' }).getByRole('listitem')).toHaveCount(5)
  await preview.screenshot({ path: artifactPath('agent-plugins-preview.png') })
  await preview.getByRole('button', { name: 'Instalar' }).click()

  await source.fill(join(PACKAGES, 'receitas-1-0'))
  await section.getByRole('button', { name: 'Ver plugin', exact: true }).click()
  await expect(preview.getByText('Agent Plugins 1.0.0')).toBeVisible()
  await preview.getByRole('button', { name: 'Instalar' }).click()

  const coach = section.getByTestId(`agent-plugin-${NAME}`)
  const recipes = section.getByTestId('agent-plugin-receitas')
  await expect(recipes.getByText(/hooks\.json só existe a partir da versão 1\.1\.0/)).toBeVisible()
  const coachSwitch = coach.getByRole('switch', { name: 'Usar Treinador de Chefes' })
  await expect(coachSwitch, 'nothing runs before the person turns it on').not.toBeChecked()
  await coachSwitch.click()
  await recipes.getByRole('switch').click()
  await expect(coach.getByText('Conectado')).toBeVisible({ timeout: 60_000 })
  await expect(settings.getByText('Plugin · treinador-de-chefes')).toBeVisible({ timeout: 30_000 })
  await coach.screenshot({ path: artifactPath('agent-plugins-installed.png') })
  await recipes.screenshot({ path: artifactPath('agent-plugins-installed-1-0.png') })

  // -- conversation -------------------------------------------------------------------------------------
  const send = (text: string) => api.evaluate((r, message) => r.sendChatMessage(message), text)
  const sent = () => llm.requests.filter((request) => request.path === '/api/chat').map((request) => JSON.stringify(request.body))
  const reached = (text: string) => sent().some((body) => body.includes(text))

  const plan = await send('HOMOLOGA_PLUGIN como venço o chefe do capítulo 3?')
  expect(plan.content, 'the answer keeps both halves: before and after the Stop hook').toBe(
    'Observe o padrão, ataque depois do terceiro golpe e guarde a cura para o fim.\n\nE leve três poções e o escudo de gelo.',
  )
  for (const text of ['PLUGIN_SESSAO', 'PLUGIN_PEDIDO', 'plugin:receitas/bolo-de-caneca', 'PLUGIN_SKILL_CORPO', 'PLANO_COM_FASES', 'PLUGIN_DEPOIS: skill', 'PLUGIN_PARADA']) {
    expect(reached(text), `${text} reached the model`).toBe(true)
  }

  const marked = await send('HOMOLOGA_PLUGIN_MCP marca uma tentativa contra o Dragão')
  expect(marked.content).toBe('Anotei a tentativa contra o Dragão.')
  const data = join(profile.userDataDir, 'agent-plugins', 'data', `plugin-${NAME}`)
  expect(readFileSync(join(data, 'diario.txt'), 'utf8'), 'the MCP server wrote to PLUGIN_DATA').toBe('Dragão\n')

  // Typed in the chat window, so the evidence is what the person sees.
  const type = async (text: string) => {
    const composer = await openComposer(page)
    await composer.fill(text)
    await composer.press('Enter')
  }
  await type('HOMOLOGA_CALCULADORA_APELIDO: abre a calculadora')
  const refusal = page.getByText('Treinador de Chefes: Partida em andamento: nada de abrir aplicativos agora.').first()
  await expect(refusal, 'the person learns which plugin refused and why').toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: artifactPath('agent-plugins-tool-denied.png') })

  await type('minha senha é HOMOLOGA_SEGREDO')
  await expect(page.getByText(/Não mande senhas na conversa/).first()).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: artifactPath('agent-plugins-prompt-denied.png') })
  expect(reached('HOMOLOGA_SEGREDO'), 'a denied prompt never reaches a model').toBe(false)

  const events = readFileSync(join(data, 'eventos.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line) as HookInput)
  expect(events[0].hook_event_name).toBe('SessionStart')
  expect(new Set(events.map((event) => event.session_id)).size, 'one session for the whole conversation').toBe(1)
  expect(events.find((event) => event.hook_event_name === 'PostToolUse' && event.tool_profile)?.tool_profile).toMatchObject({ name: 'mcp' })

  // -- turning off and removing --------------------------------------------------------------------------
  await coachSwitch.click()
  await expect(coachSwitch).not.toBeChecked()
  const before = events.length
  await send('HOMOLOGA_PLUGIN_DESLIGADO tudo bem?')
  expect(readFileSync(join(data, 'eventos.jsonl'), 'utf8').trim().split('\n'), 'a plugin that is off never runs').toHaveLength(before)
  await coach.getByRole('button', { name: /Remover plugin Treinador/ }).click()
  await coach.getByRole('button', { name: /^Confirmar/ }).click()
  await expect(coach).toBeHidden()
  expect((await api.evaluate((r) => r.getAgentPlugins())).plugins.map((plugin) => plugin.name)).toEqual(['receitas'])

  writeArtifact('agent-plugins', {
    platform: process.platform,
    events: events.map((event) => event.hook_event_name),
    toolInputs: events.filter((event) => event.hook_event_name === 'PreToolUse').map(({ tool_name, tool_input }) => ({ tool_name, tool_input })),
    answer: plan.content,
    deniedPromptReachedTheModel: false,
  })
})
