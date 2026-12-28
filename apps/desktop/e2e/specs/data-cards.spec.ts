import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// Weather, currencies, followed quotes and the morning: the app fetches and draws, the scripted model only calls
// the tool. The sources answer from a local stand-in; the text of a screen enters by the event bus.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('the forecast, a conversion, a followed quote and the morning show up as cards', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  await api.evaluate(async (r) => {
    await r.saveSetting('browser.enabled', true)
    await r.saveSetting('user.city', 'Cidade Teste')
    await r.saveSetting('user.state', 'Estado Sul')
  })
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('vai chover amanhã em Cidade Teste?')
  const widgets = await widgetsWindow(page)
  const weather = widgets.locator('[data-widget="own:weather"]')
  await expect(weather).toContainText('Cidade Teste', { timeout: 60_000 })
  await expect(weather, 'the one of the settings, of two with the name').toContainText('Estado Sul')
  await expect(weather).toContainText('80%')
  await expect(weather, 'the source asks to be named').toContainText('Open-Meteo')
  await shootWidgets(widgets, 'data-cards-1-weather')

  await say('quanto é 349 dólares em reais?')
  const sum = widgets.locator('[data-widget="own:sum"]')
  await expect(sum).toContainText(/R\$\s1\.895,80/, { timeout: 60_000 })
  await expect(sum).toContainText('349 USD')
  await expect(sum).toContainText('1 USD = 5,4321 BRL')
  await shootWidgets(widgets, 'data-cards-2-currency')

  await say('fica de olho no dólar e me avisa se cair de 5,50 ou passar de 6')
  const followed = widgets.locator('[data-widget="own:quotes"]')
  await expect(followed).toContainText('Dólar caiu para BRL 5,50 ou menos', { timeout: 60_000 })
  await expect(followed).toContainText('Aviso acima de BRL 6,00')
  await expect(followed.locator('[data-leaving]'), 'a followed quote stays').toHaveCount(0)
  await shootWidgets(widgets, 'data-cards-3-followed')

  await say('acompanha o euro também')
  await expect(followed, 'they share a card').toContainText('Cotações acompanhadas', { timeout: 60_000 })
  await expect(followed).toContainText(/R\$\s6,1234/)
  await shootWidgets(widgets, 'data-cards-4-followed-two')
  await followed.getByRole('button', { name: 'Parar de acompanhar EUR/BRL' }).click()
  await expect(followed, 'the card goes on with the other one').not.toContainText('EUR/BRL')
  await expect(followed).toContainText('Aviso acima de BRL 6,00')

  await say('bom dia, Mika!')
  const day = widgets.locator('[data-widget="own:day"]')
  await expect(day).toContainText('Reunião de teste', { timeout: 60_000 })
  await expect(day, 'the city of the settings').toContainText('Estado Sul')
  await expect(day).toContainText(/R\$\s5,43/)
  await shootWidgets(widgets, 'data-cards-5-day')

  const asked = llm.requests.length
  await followed.getByRole('button', { name: 'Parar de acompanhar' }).click()
  await expect(followed).toBeHidden({ timeout: 15_000 })
  expect(llm.requests.length, 'the button acts without the model').toBe(asked)

  await callE2eHook(page, 'publish-event', {
    eventKey: 'tools:action-progress',
    payload: {
      id: 'e2e-ocr', tool: 'vision_read', pluginId: 'core', args: { action: 'ocr' }, phase: 'finished',
      result: { success: true, data: { text: 'Aviso de teste\nA loja abre às 9h.\n**Traga um documento.**' } },
    },
  })
  const screen = widgets.locator('[data-widget="own:screen"]')
  await expect(screen).toContainText('A loja abre às 9h.')
  await expect(screen, 'text of a screen is not formatting').toContainText('**Traga um documento.**')
  await shootWidgets(widgets, 'data-cards-6-screen')
  await screen.getByRole('button', { name: 'Traduzir' }).click()
  await expect
    .poll(() => JSON.stringify(llm.requests.slice(asked)), { timeout: 30_000, message: 'she gets the request with the text' })
    .toMatch(/Traduzir.*A loja abre às 9h/)

  writeArtifact('data-cards', { rainTomorrow: '80%', converted: '1.895,80', followedStoppedWithoutTheModel: true })
})
