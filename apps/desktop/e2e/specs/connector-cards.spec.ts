import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// A2UI over MCP: a connector sends a card with its answer, and the buttons of the card call that
// connector back. The connector is a script of ours and the cinema does not exist.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  saveMcpServer(payload: { name: string; spec: Record<string, unknown> }): Promise<{ ok: boolean; error?: string }>
  sendChatMessage(text: string): Promise<{ content: string }>
}
type Line = { call?: string; args?: Record<string, unknown>; filledIn?: Record<string, unknown>; capabilities?: unknown }

test('a connector puts a card on the desktop and its buttons call it back', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  const log = join(mkdtempSync(join(tmpdir(), 'mika-e2e-cinema-')), 'calls.jsonl')
  const lines = () => readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as Line)
  const calls = (name: string) => lines().filter((line) => line.call === name)

  await api.evaluate((r) => r.saveSetting('mcp.enabled', true))
  const script = join(__dirname, '..', 'fixtures', 'fake-mcp-cinema-server.mjs')
  const spec = { command: 'node', args: [script], env: { CINEMA_LOG: log } }
  const saved = await api.evaluate((r, server) => r.saveMcpServer({ name: 'e2e-cinema', spec: server }), spec)
  expect(saved.ok, saved.error).toBe(true)
  expect(JSON.stringify(lines()[0].capabilities), 'the connector knows it can send cards').toContain('org.a2ui/ui')

  // 1. The answer of the tool brings the card; the model only gets the words.
  await api.evaluate((r) => void r.sendChatMessage('tem sessão de cinema hoje?'))
  const dialog = page.getByRole('dialog')
  const allow = () => dialog.getByRole('button', { name: 'Permitir', exact: true }).click()
  await expect(dialog).toBeVisible({ timeout: 60_000 })
  await allow()
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="mcp:e2e-cinema:sessions"]')
  await expect(card).toContainText('Filme de Teste', { timeout: 60_000 })
  await expect(card).toContainText('Sala 1, dublado')
  await expect(card, 'the window says whose card it is').toContainText('Conector e2e-cinema')
  await expect(page.getByText('Tem duas sessões hoje').first()).toBeVisible({ timeout: 60_000 })
  await expect(widgets.locator('[data-widget="activity"]')).toBeHidden({ timeout: 20_000 })
  await shootWidgets(widgets, 'connector-cards-1-card')
  const requests = JSON.stringify(llm.requests)
  expect(requests).toContain('Filme de Teste: 19:00 e 21:30')
  expect(requests, 'the model does not pay for the drawing').not.toContain('updateDataModel')
  expect(requests, 'the model cannot click for the user').not.toContain('mcp_e2e_cinema_a2ui_action')
  expect(requests).not.toContain('mcp_e2e_cinema_next_day')

  // 2. A click goes to the connector, with what was chosen, and its answer changes the card.
  await card.getByText('21:30', { exact: true }).click()
  await card.getByRole('button', { name: 'Reservar' }).click()
  await expect(card).toContainText('Reserva de teste feita para 21:30.')
  await expect(card).toContainText('Hoje, reservado')
  await shootWidgets(widgets, 'connector-cards-2-reserved')
  const [click] = calls('a2ui_action')
  expect(click.args).toMatchObject({ name: 'reserve', surfaceId: 'sessions', context: { time: ['21:30'] } })
  expect(click.filledIn).toMatchObject({ sessions: { time: ['21:30'], seats: 2 } })

  // 3. A tool called from the card passes the same permission as when the model calls it.
  await card.getByRole('button', { name: 'Outro dia' }).click()
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: test.info().outputPath('dialog.png') })
  await allow()
  await expect(card).toContainText('Amanhã')
  await expect(card.getByText('21:30', { exact: true }), 'the rest of the card is as it was').toBeVisible()

  await card.getByRole('button', { name: 'Cancelar tudo' }).click()
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Negar', exact: true }).click()
  await expect(card).toContainText('Você não permitiu')
  await shootWidgets(widgets, 'connector-cards-3-denied')
  expect(calls('cancel_all'), 'a no is a no').toEqual([])

  // 4. Without the connector the card stays, and says why nothing happens.
  await api.evaluate((r) => r.saveSetting('mcp.enabled', false))
  await expect(async () => {
    await card.getByRole('button', { name: 'Reservar' }).click()
    await expect(card).toContainText('Este conector está desligado', { timeout: 2_000 })
  }).toPass({ timeout: 20_000 })
  await card.getByRole('button', { name: 'Fechar cartão' }).click()
  await expect(card).toBeHidden()

  writeArtifact('connector-cards', { calls: lines().map(({ call, args }) => ({ call, args })) })
})
