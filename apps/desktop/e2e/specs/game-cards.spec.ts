import type { Locator, Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// "Where do I get this?" in the middle of a game: the app reads the wiki of the game (`fake-game-wiki`),
// brings its pictures itself and marks the place on its map.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

/** Where the middle of a pin is, in percent of `within`: the picture of the map, or the frame it moves in. */
async function spotOf(map: Locator, name: string, within = map.getByRole('img')) {
  const [pin, picture] = await Promise.all([map.getByRole('button', { name }).boundingBox(), within.boundingBox()])
  if (!pin || !picture) throw new Error(`${name} is not drawn`)
  return {
    x: Math.round(((pin.x + pin.width / 2 - picture.x) / picture.width) * 100),
    y: Math.round(((pin.y + pin.height / 2 - picture.y) / picture.height) * 100),
  }
}

test('with the help ladder on, a question about a game is answered with its wiki: hint first, then steps, map, pictures and numbers', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate(async (r) => {
    await r.saveSetting('browser.enabled', true)
    await r.saveSetting('gamer-companion.helpLadderEnabled', true)
  })
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('onde pego a Espada do Eco?')
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="own:game"]')
  await expect(card).toContainText('Procure perto de onde os sinos tocam.', { timeout: 60_000 })
  await expect(card.getByRole('tab'), 'the map, the pictures and the numbers could be the answer').toHaveCount(0)
  await expect(card.getByRole('button', { name: 'Ver no mapa' })).toBeVisible()
  const spoiler = card.getByRole('button', { name: /Tem spoiler/ })
  await expect(card).not.toContainText('irmão da ferreira')
  await shootWidgets(widgets, 'game-cards-1-hint')
  await spoiler.click()
  await expect(card).toContainText('irmão da ferreira')

  await card.getByRole('button', { name: 'Quero mais ajuda' }).click()
  await expect(card).toContainText('Passo 1 de 3', { timeout: 60_000 })
  await expect(card.getByRole('button', { name: 'Quero mais ajuda' }), 'there is no more to ask for').toHaveCount(0)
  await card.getByRole('button', { name: 'Próximo passo' }).click()
  await expect(card).toContainText('Vá até a Igreja dos Sinos')
  await expect(card).toContainText('Fraquezas')
  await shootWidgets(widgets, 'game-cards-2-answer')

  await card.getByRole('tab', { name: 'Mapa' }).click()
  const map = card.getByRole('region', { name: /Mapa/ })
  await expect(map.getByRole('img')).toBeVisible()
  await expect(card).toContainText('Lugares citados na página da wiki')
  await expect(map.getByRole('button')).toHaveCount(1)
  await expect.poll(() => spotOf(map, 'Church of Bells')).toEqual({ x: 60, y: 30 })
  await shootWidgets(widgets, 'game-cards-3-map')

  await card.getByRole('tab', { name: 'Detalhes' }).click()
  await expect(card).toContainText('Dano')
  await expect(card).toContainText('6.5')
  await shootWidgets(widgets, 'game-cards-4-details')

  await say('quero ver imagens da Espada do Eco')
  await expect(card).toContainText('1/2', { timeout: 60_000 })
  await card.getByRole('button', { name: 'Próxima imagem' }).click()
  await expect(card.getByRole('img', { name: 'The Glass Knight' })).toBeVisible()
  await shootWidgets(widgets, 'game-cards-5-pictures')

  await say('mostra o mapa do Torre do Eco')
  await expect(map.getByRole('button')).toHaveCount(3, { timeout: 60_000 })
  await card.getByRole('button', { name: 'Smith' }).last().click()
  await expect(card).toContainText('Sells fire resin.')
  await expect.poll(() => spotOf(map, 'Smith', map), 'picked in the list, it comes to the middle').toEqual({ x: 50, y: 50 })
  await map.focus()
  await map.press('ArrowRight')
  await expect.poll(() => spotOf(map, 'Smith', map), 'the arrows move the map').toEqual({ x: 35, y: 50 })
  await card.getByRole('button', { name: 'Ver o mapa todo' }).click()
  await expect.poll(() => spotOf(map, 'Smith', map)).toEqual({ x: 67, y: 70 })
  await shootWidgets(widgets, 'game-cards-6-whole-map')

  writeArtifact('game-cards', { churchAt: { x: 60, y: 30 }, smithAt: await spotOf(map, 'Smith') })
})
