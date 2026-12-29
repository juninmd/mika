import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// A second game of a series, as Counter-Strike 2 and Half-Life 2 are: the wiki has the name of the series, writes the
// numbers of all its games side by side, and names every corner of the maps. The chapters are in another site.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('a game of a series gets its own numbers, the corners of its maps and the way through a chapter', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('quanto custa a Espada do Eco no Torre do Eco 2?')
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="own:game"]')
  await card.getByRole('tab', { name: 'Detalhes' }).click({ timeout: 60_000 })
  await expect(card).toContainText('$2700')
  await expect(card, 'the price of the first game').not.toContainText('$2500')
  await shootWidgets(widgets, 'game-series-1-numbers')

  await say('mostra a Arena de Vidro do Torre do Eco 2')
  const map = card.getByRole('region', { name: /Glass Arena/ })
  await expect(map.getByRole('button')).toHaveCount(16, { timeout: 60_000 })
  await shootWidgets(widgets, 'game-series-2-map')
  await card.getByRole('button', { name: 'Bombsite', exact: true }).click()
  await expect(map.getByRole('button')).toHaveCount(2)
  await expect(map.getByRole('button', { name: 'Bombsite A' })).toHaveAttribute('aria-pressed', 'true')
  await shootWidgets(widgets, 'game-series-3-bombsites')

  await say('onde fica o Palace na Arena de Vidro?')
  await expect(map.getByRole('button'), 'that corner alone').toHaveCount(1, { timeout: 60_000 })
  await expect(map.getByRole('button', { name: 'Palace' })).toBeVisible()
  await shootWidgets(widgets, 'game-series-4-corner')

  await say('como passo da Escada dos Sinos no Torre do Eco 2?')
  await expect(card).toContainText('Passo 1 de 3', { timeout: 60_000 })
  await expect(card).toContainText('strategywiki.org')
  await expect(card, 'the chapter of another game').not.toContainText('Outro Jogo')
  await shootWidgets(widgets, 'game-series-5-chapter')

  writeArtifact('game-series', { card: (await card.innerText()).split('\n').filter(Boolean) })
})
