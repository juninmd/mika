import type { Locator, Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// Asking for a quote puts a card on the desktop, whether or not the model thinks of drawing one, and the
// card leaves by itself with a bar that says when. Prices come from a local stand-in of the source.
type Runtime = {
  saveSetting(path: string, value: unknown): Promise<unknown>
  sendChatMessage(text: string): Promise<{ content: string }>
}

/** Width of the bar on screen, 0 to 1. */
const barLeft = (card: Locator) =>
  card.locator('[data-leaving]').evaluate((track) => {
    const bar = track.firstElementChild as HTMLElement
    return bar.getBoundingClientRect().width / track.getBoundingClientRect().width
  })

test('a quote shows its card, counts down to leaving and waits while it is read', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page: Page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)
  await api.evaluate((r) => r.saveSetting('browser.enabled', true))
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('quanto tá o dólar?')
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="quote"]')
  await expect(card).toContainText('Dólar hoje', { timeout: 60_000 })
  await expect(card).toContainText(/R\$\s5,4321/)
  await expect(card).toContainText('-0,42% no dia')
  await expect(card).toContainText(/Cotação de \d\d\/\d\d \d\d:\d\d · Yahoo Finance/)
  const chart = card.getByRole('slider', { name: 'Últimos 30 dias' })
  await expect(chart, 'the day without a close is left out').toHaveAttribute('max', '20')
  await expect(chart).toHaveAttribute('aria-valuetext', /^\d\d\/\d\d: 5,43$/)
  await shootWidgets(widgets, 'market-quote-1-dollar')

  // What she says comes from the source, not from her head.
  const answered = JSON.stringify(llm.requests)
  expect(answered).toContain('5.4321')

  // The step of the search leaves first: its bar goes down and it goes with it.
  const activity = widgets.locator('[data-widget="activity"]')
  await expect(activity).toContainText('Consultando a cotação')
  const start = await barLeft(activity)
  await widgets.waitForTimeout(1500)
  const later = await barLeft(activity)
  expect(later).toBeLessThan(start)
  await shootWidgets(widgets, 'market-quote-2-bars')
  await expect(activity).toBeHidden({ timeout: 15_000 })

  // Reading the card fills the bar again and stops it; letting go starts it over.
  await card.hover()
  await expect(card.locator('[data-leaving="held"]')).toBeVisible()
  expect(await barLeft(card)).toBeCloseTo(1, 1)
  await widgets.waitForTimeout(1500)
  expect(await barLeft(card)).toBeCloseTo(1, 1)
  await shootWidgets(widgets, 'market-quote-3-held')
  await widgets.mouse.move(0, 0)
  await expect(card.locator('[data-leaving="running"]')).toBeVisible()

  // Several at once, an index in points and not in money.
  await say('e o euro e o Ibovespa?')
  await expect(card).toContainText('Mercado hoje', { timeout: 60_000 })
  await expect(card).toContainText('123.456,78')
  await expect(card).toContainText('+0,63% no dia')
  await shootWidgets(widgets, 'market-quote-4-several')
  await expect(card).toBeHidden({ timeout: 60_000 })

  writeArtifact('market-quote', { barAtStart: start, barLater: later, cardLeftByItself: true })
})
