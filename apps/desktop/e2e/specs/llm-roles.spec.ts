import type { Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// Coordinator + subagents: the chat model delegates two tasks, each one runs on the model set for
// the subagent role (not the chat model), with read-only tools only. Background mode answers at
// once and Mika announces the result later. The usage panel then shows the cost split by role.
type Runtime = {
  sendChatMessage(text: string): Promise<{ content: string }>
  saveSetting(path: string, value: unknown): Promise<unknown>
  getChatHistory(): Promise<{ messages: { role: string; content: string }[] }>
  getSettingsConfig(): Promise<{ config: { llm: { subagentModel?: string } } }>
  getTokenUsage(): Promise<{ byRole?: { surface: string; provider: string; model: string; interactions: number }[] }>
}

type ChatBody = { model?: string; tools?: { function?: { name?: string } }[]; messages?: { content?: unknown }[] }

const runtime = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

async function openLlmSettings(page: Page): Promise<Page> {
  const settingsPromise = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Núcleo LLM')
  await settings.keyboard.press('Enter')
  return settings
}

test('delegated tasks run on the subagent model and the usage panel splits cost by role', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtime(page)
  await api.evaluate(async (r) => {
    await r.saveSetting('llm.subagentModel', 'fake-subagent')
    await r.saveSetting('llm.backgroundModel', 'fake-background')
  })

  const chatBodies = () => llm.requests.filter((request) => request.path === '/api/chat').map((r) => r.body as ChatBody)
  const subagentCalls = () => chatBodies().filter((body) => body.model === 'fake-subagent')
  const toolNames = (body: ChatBody) => (body.tools ?? []).map((tool) => tool.function?.name ?? '')

  await api.evaluate((r) => r.sendChatMessage('HOMOLOGA_DELEGAR: compara o preço do jogo A e do jogo B'))
  expect(subagentCalls().length, 'one subagent turn per delegated task').toBe(2)
  for (const call of subagentCalls()) {
    expect(JSON.stringify(call.messages), 'a subagent sees its task, not the conversation').toContain('HOMOLOGA_SUBTAREFA')
    expect(toolNames(call), 'read-only tools, never delegate again').toEqual(['read_more', 'web'])
  }
  // `delegate` is called through the catalog, so its name is not in the list: the user's own words are what tells her request.
  const hers = chatBodies().filter((body) => JSON.stringify(body.messages).includes('HOMOLOGA_DELEGAR:') && toolNames(body).length > 0)
  expect(new Set(hers.map((body) => body.model)), 'the coordinator stays on the chat model').toEqual(new Set(['fake-model']))

  // Background mode: the reply comes back before the helpers finish, and Mika speaks up when they do.
  const before = (await api.evaluate((r) => r.getChatHistory())).messages.length
  await api.evaluate((r) => r.sendChatMessage('HOMOLOGA_DELEGAR_FUNDO: pesquisa isso com calma'))
  await expect
    .poll(async () => (await api.evaluate((r) => r.getChatHistory())).messages.length, { timeout: 90_000 })
    .toBeGreaterThanOrEqual(before + 3)
  const history = (await api.evaluate((r) => r.getChatHistory())).messages
  expect(history.at(-1)?.role, 'the announcement is a message from Mika').toBe('assistant')
  expect(subagentCalls().length).toBe(4)

  // Usage rows land after the turn (off the reply path): wait for all four subagent turns.
  await expect
    .poll(
      async () =>
        (await api.evaluate((r) => r.getTokenUsage())).byRole?.find((row) => row.surface === 'subagent')?.interactions,
      { timeout: 30_000 },
    )
    .toBe(4)
  const byRole = (await api.evaluate((r) => r.getTokenUsage())).byRole ?? []
  const subagentRow = byRole.find((row) => row.surface === 'subagent')
  expect(subagentRow).toMatchObject({ provider: 'ollama', model: 'fake-subagent', interactions: 4 })
  expect(byRole.map((row) => row.surface)).toContain('chat')

  const settings = await openLlmSettings(page)
  const roles = settings.getByTestId('llm-roles-card')
  await roles.scrollIntoViewIfNeeded()
  await expect(settings.getByText('Modelos por papel')).toBeVisible()
  // Picked from the server's own catalog, never typed: the saved choice is the highlighted row.
  const choice = (name: string) => roles.getByRole('button', { name }).last()
  await expect(choice('fake-subagent')).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })
  await settings.screenshot({ path: artifactPath('llm-roles-card.png') })
  const savedSubagentModel = async () =>
    (await api.evaluate((r) => r.getSettingsConfig())).config.llm.subagentModel
  await choice('Modelo do provedor (padrão)').click()
  await expect.poll(savedSubagentModel).toBe('')
  await choice('fake-background').click()
  await expect.poll(savedSubagentModel).toBe('fake-background')

  const usage = settings.getByTestId('token-usage-roles')
  await usage.scrollIntoViewIfNeeded()
  await expect(usage.locator('tr[data-role="subagent"]')).toContainText('fake-subagent')
  await expect(usage.locator('tr[data-role="chat"]')).toContainText('fake-model')
  await settings.screenshot({ path: artifactPath('llm-usage-by-role.png') })

  writeArtifact('llm-roles', {
    coordinatorModel: hers[0]?.model,
    subagentModel: subagentCalls()[0]?.model,
    subagentTools: toolNames(subagentCalls()[0] as ChatBody),
    subagentTurns: subagentCalls().length,
    backgroundAnnounced: history.at(-1)?.role === 'assistant',
    rolesInUsagePanel: byRole.map((row) => `${row.surface}:${row.model}`).sort(),
  })
})
