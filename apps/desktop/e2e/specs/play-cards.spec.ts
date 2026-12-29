import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// The store, the animes, the library and what the PC knows about itself. The store and AniList answer from a local
// stand-in; the library enters by the event bus, since there is no Steam on the machine of the test.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  executeTool(name: string, args: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('a price, an episode with its reminder, dice, the PC and the library show up as cards', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('quanto tá o Torre do Eco na Steam?')
  const widgets = await widgetsWindow(page)
  const card = (id: string) => widgets.locator(`[data-widget="own:${id}"]`)
  await expect(card('store')).toContainText('R$ 53,39', { timeout: 60_000 })
  await expect(card('store').locator('del')).toHaveText('R$ 88,99')
  await expect(card('store'), 'the text of the store is not HTML').toContainText('Estúdio Teste')
  await expect(card('store').locator('img')).toBeVisible()
  await shootWidgets(widgets, 'play-cards-1-store')
  await card('store').getByRole('button', { name: 'O que há de novo?' }).click()
  await expect(card('news')).toContainText('Atualização 1.4', { timeout: 60_000 })
  await expect(card('news'), 'the label is for the model').not.toContainText('INSTRUCOES')
  await shootWidgets(widgets, 'play-cards-2-news')

  await say('que jogo tá de graça agora?')
  await expect(card('free-games')).toContainText('Epic Games Store · US$39.99', { timeout: 60_000 })
  await expect(card('free-games')).toContainText('IndieGala')
  await expect(card('free-games'), 'what ended is not offered').not.toContainText('acabou')
  await expect(card('free-games')).toContainText('Fonte: GamerPower')
  await shootWidgets(widgets, 'play-cards-10-free-games')

  await say('qual o recorde mundial de Torre do Eco?')
  await expect(card('records')).toContainText('24:44.083', { timeout: 60_000 })
  await expect(card('records')).toContainText('1:37:16.372')
  await expect(card('records')).toContainText('ana_corre')
  await shootWidgets(widgets, 'play-cards-11-records')

  await say('quando sai o próximo episódio de Sinos da Ilha?')
  await expect(card('anime'), 'the season that is on').toContainText('Sinos da Ilha 2', { timeout: 60_000 })
  await expect(card('anime')).toContainText('Canal Teste')
  await expect(card('anime')).not.toContainText('Twitter')
  await shootWidgets(widgets, 'play-cards-3-anime')
  const asked = llm.requests.length
  await card('anime').getByRole('button', { name: 'Me lembre quando sair' }).click()
  const reminder = widgets.locator('[data-widget^="own:reminder:"]')
  await expect(reminder).toContainText('Episódio 5 de Sinos da Ilha 2')
  await expect(card('anime'), 'the button did what it says').toBeHidden()
  await shootWidgets(widgets, 'play-cards-4-reminder')
  expect(llm.requests.length, 'the button acts without the model').toBe(asked)

  await say('que anime sai hoje?')
  await expect(card('anime-day')).toContainText('Oficina de Vidro', { timeout: 60_000 })
  await expect(card('anime-day')).not.toContainText('Só para adultos')
  await shootWidgets(widgets, 'play-cards-5-today')

  await say('rola 4d6 e tira o menor')
  await expect(card('dice')).toContainText('4d6dl1', { timeout: 60_000 })
  await shootWidgets(widgets, 'play-cards-6-dice')
  const rolls = llm.requests.length
  const before = await card('dice').innerText()
  await expect(async () => {
    await card('dice').getByRole('button', { name: 'Rolar de novo' }).click()
    await widgets.waitForTimeout(400)
    expect(await card('dice').innerText()).not.toBe(before)
  }, 'the same roll twice in a row is possible, always is not').toPass({ timeout: 15_000 })
  expect(llm.requests.length, 'rolling again does not ask her').toBe(rolls)

  await say('como está meu PC?')
  await expect(card('pc')).toContainText('Memória', { timeout: 60_000 })
  await shootWidgets(widgets, 'play-cards-7-pc')

  await api.evaluate(async (r) => {
    await r.executeTool('routine', { action: 'create', name: 'Beber água', prompt: 'Lembre de beber água', kind: 'daily', atTime: '15:00' })
  })
  await say('quais são as minhas rotinas?')
  await expect(card('routines')).toContainText('Beber água', { timeout: 60_000 })
  await shootWidgets(widgets, 'play-cards-8-routines')

  const finished = (tool: string, args: object, data: object) =>
    callE2eHook(page, 'publish-event', {
      eventKey: 'tools:action-progress',
      payload: { id: `e2e-${tool}`, tool, pluginId: 'core', args, phase: 'finished', result: { success: true, data } },
    })
  const cover = await card('routines').evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 60, height: 90 })
    const paint = canvas.getContext('2d')
    if (paint) {
      paint.fillStyle = 'rgb(90,140,190)'
      paint.fillRect(0, 0, 60, 90)
    }
    return canvas.toDataURL('image/jpeg')
  })
  await finished('steam', { action: 'library', mode: 'list' }, {
    games: [
      { appId: '990001', name: 'Torre do Eco', installed: true, playtime: '120h', art: cover },
      { appId: '990002', name: 'Oficina de Vidro', installed: false, playtime: '35h', art: null },
    ],
  })
  await expect(card('library').getByRole('button', { name: /Torre do Eco/ })).toBeVisible()
  await expect(card('library').locator('img')).toBeVisible()
  await expect(card('library').getByRole('button', { name: /Oficina de Vidro/ }), 'it is not installed').toHaveCount(0)
  await finished('game_session', { action: 'playtime' }, {
    today: { totalDuration: '1h30min', byGame: [] },
    last7Days: { totalDuration: '9h', byGame: [{ game: 'Torre do Eco', duration: '6h' }, { game: 'Oficina de Vidro', duration: '3h' }] },
  })
  await expect(card('hours')).toContainText('1h30min')
  await shootWidgets(widgets, 'play-cards-9-library')

  writeArtifact('play-cards', { price: 'R$ 53,39', reminderWithoutTheModel: true, rolledAgainWithoutTheModel: true })
})
