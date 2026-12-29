import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { agentStatuses, setUpCodeAgent } from '../fixtures/code-agent'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// The app draws these cards by itself: the scripted model never calls `widget`, and every figure on them is
// what the tool answered. What has no local stand-in (Steam, a full memory) enters by the event bus, with the
// payload its module publishes.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

const finished = (page: Page, tool: string, args: unknown, data: unknown) =>
  callE2eHook(page, 'publish-event', {
    eventKey: 'tools:action-progress',
    payload: { id: `e2e-${tool}`, tool, pluginId: 'core', args, phase: 'finished', result: { success: true, data } },
  })

test('what she did shows up as a card, with buttons that act at once', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('quanto é 15% de 349?')
  const widgets = await widgetsWindow(page)
  const cards = widgets.locator('[data-widget^="own:"]')
  const sum = widgets.locator('[data-widget="own:sum"]')
  await expect(sum).toContainText('52,35', { timeout: 60_000 })
  await expect(sum).toContainText('349 × 0.15')
  await shootWidgets(widgets, 'live-cards-1-sum')

  await say('pesquisa sobre auroras boreais')
  const search = widgets.locator('[data-widget="own:search"]')
  await expect(search.getByRole('button', { name: /Onde ver auroras boreais/ })).toBeVisible({ timeout: 60_000 })
  await expect(search).toContainText('museu.example.net')
  await expect(search, 'the pictures come after the sources').toContainText('1/2', { timeout: 30_000 })
  await expect(search.getByRole('img', { name: /Aurora boreal/ }).first()).toBeVisible()
  await expect(search).toContainText('Resumo de teste da página.')
  await expect(search, 'the label for the model is not for people').not.toContainText('INSTRUCOES')
  await shootWidgets(widgets, 'live-cards-2-search')

  // One minute, and the sweep of the scheduler up to twenty seconds after it.
  await say('me lembra em 1 minuto de tirar o bolo')
  const reminder = widgets.locator('[data-widget^="own:reminder:"]')
  await expect(reminder).toContainText(/0[01]:\d\d/, { timeout: 60_000 })
  await expect(reminder.getByRole('button', { name: 'Cancelar lembrete' })).toBeVisible()
  await shootWidgets(widgets, 'live-cards-3-reminder')
  const snooze = reminder.getByRole('button', { name: 'Adiar 10 min' })
  await expect(snooze).toBeVisible({ timeout: 100_000 })
  await expect(reminder).toContainText('Está na hora')
  await shootWidgets(widgets, 'live-cards-4-reminder-due')
  const askedBefore = llm.requests.length
  await snooze.click()
  await expect(reminder, 'the old card left and a new one counts ten minutes').toContainText(/09:\d\d/, { timeout: 15_000 })
  await expect(reminder).toHaveCount(1)
  expect(llm.requests.slice(askedBefore).some((request) => JSON.stringify(request).includes('Adiar 10 min'))).toBe(false)
  await reminder.getByRole('button', { name: 'Cancelar lembrete' }).click()
  await expect(reminder).toBeHidden()

  await finished(page, 'steam', { action: 'achievements', appId: 480 }, {
    appId: 480, gameName: 'Jogo de Teste', total: 40, unlocked: 27, locked: 13, completionPct: 68, installed: true, playtime: '31h20min',
    recentlyUnlocked: [{ name: 'Primeira vitória', description: 'Vença uma partida' }, { name: 'Colecionador', description: 'Junte 50 itens' }],
  })
  const steam = widgets.locator('[data-widget="own:steam"]')
  await expect(steam).toContainText('Faltam 13 conquistas')
  await expect(steam.getByRole('button', { name: 'Abrir o jogo' })).toBeVisible()
  await shootWidgets(widgets, 'live-cards-5-steam')

  await finished(page, 'recommend_media', { type: 'anime' }, {
    type: 'anime',
    recommendations: [
      { title: 'Anime de Teste A', reason: 'Tem o mesmo clima do último que você viu.', rating: 9 },
      { title: 'Anime de Teste B', reason: 'Curto, dá para ver em um dia.', rating: 8 },
    ],
  })
  const suggestions = widgets.locator('[data-widget="own:suggestions"]')
  await expect(suggestions).toContainText('9/10')
  await shootWidgets(widgets, 'live-cards-6-suggestions')
  await suggestions.getByRole('button', { name: 'Já vi estes' }).click()
  await expect
    .poll(() => llm.requests.some((request) => JSON.stringify(request).includes('Já vi estes') && JSON.stringify(request).includes('Anime de Teste B')), {
      timeout: 30_000,
      message: 'she hears which ones were seen',
    })
    .toBe(true)

  await callE2eHook(page, 'publish-event', {
    eventKey: 'hardware:alert',
    payload: { level: 'critical', free: '1.1 GB', total: '32.0 GB', usedPercent: 96, top: [{ name: 'navegador', memory: '9.8 GB' }, { name: 'jogo', memory: '7.1 GB' }], closable: null },
  })
  const memory = widgets.locator('[data-widget="own:memory"]')
  await expect(memory).toContainText('96')
  await expect(memory).toContainText('9.8 GB')
  await expect(memory).toContainText('1.1 GB livres de 32.0 GB, somando a memória virtual')
  await expect(memory.getByRole('button', { name: /^Fechar navegador/ })).toHaveCount(0)
  await shootWidgets(widgets, 'live-cards-7-memory')
  await memory.getByRole('button', { name: 'Agora não' }).click()
  await expect(memory).toBeHidden()

  await callE2eHook(page, 'publish-event', { eventKey: 'hardware:alert', payload: { level: 'warning', free: '3.0 GB', total: '32.0 GB', usedPercent: 91, top: [], closable: null } })
  await expect(memory).toContainText('91')
  await callE2eHook(page, 'publish-event', { eventKey: 'hardware:alert', payload: { level: 'ok' } })
  await expect(memory, 'the memory is back').toBeHidden()

  writeArtifact('live-cards', { sum: '52,35', snoozedWithoutTheModel: true, left: await cards.count() })
})

test('a code agent is followed on its card and stops from there', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const cwd = await setUpCodeAgent(page, 15_000)
  const api = await runtimeOf(page)
  await api.evaluate((r, text) => void r.sendChatMessage(text), `HOMOLOGA_DELEGAR_CODIGO ${cwd}`)
  await page.getByRole('button', { name: 'Permitir', exact: true }).click({ timeout: 30_000 })

  const widgets = await widgetsWindow(page)
  const agent = widgets.locator('[data-widget^="own:agent:"]')
  await expect(agent).toContainText('Fake ACP', { timeout: 30_000 })
  await expect(agent).toContainText('Plano: 1 de 3 etapas', { timeout: 30_000 })
  await expect(agent).toContainText('pnpm test')
  const time = agent.getByRole('timer')
  const before = await time.textContent()
  await expect(time).not.toHaveText(before ?? '')
  await shootWidgets(widgets, 'live-cards-8-agent')

  await agent.getByRole('button', { name: 'Parar' }).click()
  await expect.poll(() => agentStatuses(page), { timeout: 30_000 }).toContain('cancelled')
  await expect(agent).toContainText('Parou', { timeout: 15_000 })
  await expect(agent.getByRole('button', { name: 'Parar' })).toHaveCount(0)
  await shootWidgets(widgets, 'live-cards-9-agent-stopped')
  writeArtifact('live-cards-agent', { timeBefore: before, statuses: await agentStatuses(page) })
})
