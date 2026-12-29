import type { Locator, Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// "Me dê uma imagem do G-Man" got words, and so did a question about a game: the picture has to be on the card.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

/** Drawn for real: a picture that failed to load is in the page too. */
const widthOf = (picture: Locator) => picture.evaluate((image) => (image as HTMLImageElement).naturalWidth)

test('pictures come when asked for, and with the answer about a game', async ({ app }) => {
  test.setTimeout(180_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('me dê uma imagem do Cavaleiro de Vidro')
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="own:pictures"]')
  const knight = card.getByRole('img', { name: /Cavaleiro de Vidro/ })
  await expect(knight).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => widthOf(knight)).toBeGreaterThan(0)
  await expect(card, 'where it came from').toContainText('Cavaleiro de Vidro')
  await expect(card, 'the label for the model is not for people').not.toContainText('INSTRUCOES')
  await shootWidgets(widgets, 'picture-cards-1-asked-for')
  const asked = await widthOf(knight)
  await card.getByRole('button', { name: 'Fechar cartão' }).click()
  await expect(card).toBeHidden()

  await say('como consigo a Espada do Eco?')
  const game = widgets.locator('[data-widget="own:game"]')
  await expect(game).toContainText('Passo 1 de 3', { timeout: 60_000 })
  const sword = game.getByRole('img').first()
  await expect(sword, 'beside the words, with no tab to open').toBeVisible()
  await expect.poll(() => widthOf(sword)).toBeGreaterThan(0)
  await expect(game.getByRole('tab', { name: 'Mapa' })).toBeVisible()
  await expect(game.getByRole('button', { name: 'Quero mais ajuda' }), 'nothing is held back unless the owner wants it so').toHaveCount(0)
  await shootWidgets(widgets, 'picture-cards-2-game')

  writeArtifact('picture-cards', { knightWidth: asked, swordWidth: await widthOf(sword) })
})
