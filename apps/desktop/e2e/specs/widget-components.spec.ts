import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// The components Mika has on top of the basic catalog of A2UI, in cards the model composes: they show what
// the data says, and the ones that move or take a click really do.
type Runtime = { sendChatMessage(text: string): Promise<{ content: string }> }

const say = (page: Page, words: string) =>
  page.evaluate((text) => {
    void (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.sendChatMessage(text)
  }, words)

test('the cards of charts, tables, steps and countdowns show the data and answer to the user', async ({ app, llm }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const close = (card: ReturnType<Page['locator']>) => card.getByRole('button', { name: 'Fechar cartão' }).click()

  // 1. Numbers and charts. The line is read point by point, with the keyboard too.
  await say(page, 'como foi minha semana de jogo?')
  const widgets = await widgetsWindow(page)
  const week = widgets.locator('[data-widget="week"]')
  await expect(week).toContainText('14,5 h', { timeout: 60_000 })
  await expect(week.getByRole('listitem').filter({ hasText: 'Celeste' })).toContainText('4,5 h')
  await expect(week.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75')
  await expect(week.getByRole('note')).toContainText('Dormiu pouco')
  const line = week.getByRole('slider', { name: 'Horas por dia' })
  await expect(line).toHaveAttribute('aria-valuetext', 'dom: 1 h')
  await line.press('ArrowLeft')
  await expect(week).toContainText('sáb: 5 h')
  await shootWidgets(widgets, 'widget-components-1-charts')
  await line.hover({ position: { x: 1, y: 20 } })
  await expect(week).toContainText('seg: 1 h')

  // 2. Steps and a clock that runs by itself. Two cards are taller than the window: the new one is seen.
  await say(page, 'cadê meu teclado novo?')
  const order = widgets.locator('[data-widget="order"]')
  await expect(order).toContainText('TESTE-0001', { timeout: 60_000 })
  await expect(order).toContainText('A caminho')
  await expect(order.getByRole('listitem')).toHaveCount(4)
  await expect(order.getByRole('listitem').nth(2)).toContainText('Em andamento')
  const clock = order.getByRole('timer')
  await expect(clock).toContainText(/2:59:\d\d/)
  await expect(clock).toBeInViewport({ ratio: 1 })
  await close(week)
  const before = await clock.innerText()
  await expect.poll(() => clock.innerText(), { message: 'the countdown runs' }).not.toBe(before)
  await shootWidgets(widgets, 'widget-components-2-order')
  await close(order)

  // 3. A comparison whose rows are buttons.
  await say(page, 'Celeste ou Hades, qual eu jogo?')
  const games = widgets.locator('[data-widget="games"]')
  await expect(games.getByRole('row', { name: 'Hades Roguelike 22' })).toBeVisible({ timeout: 60_000 })
  await expect(games).toContainText('4,5/5')
  await expect(games.getByText('steam://run/504230')).toBeVisible()
  await shootWidgets(widgets, 'widget-components-3-comparison')
  const sent = llm.requests.length
  await games.getByRole('button', { name: /Hades/ }).click()
  const answer = () => JSON.stringify(llm.requests.slice(sent))
  await expect.poll(answer, { message: 'the click reaches the model as a message of the user' }).toContain('Quero este')
  expect(answer(), 'with the row that was clicked').toMatch(/game[^}]*Hades/)

  writeArtifact('widget-components', { countdownRan: true, lineReadWithTheKeyboard: 'sáb: 5 h', rowReachedTheModel: 'Hades' })
})
