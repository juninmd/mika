import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { waitForSettled } from '../fixtures/settled'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// A passing card has a bar and a short time. Pinning it keeps it through its own expiry and three new
// cards; unpinning starts its whole reading time again and it leaves by itself.
type Runtime = {
  sendChatMessage(text: string): Promise<{ content: string }>
}

const runtimeOf = (page: Page) =>
  page.evaluateHandle(() => (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime)

test('a pinned card outlives its time and new cards until released', async ({ app }) => {
  test.setTimeout(240_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const api = await runtimeOf(page)
  const say = (text: string) => api.evaluate((r, words) => void r.sendChatMessage(words), text)

  await say('mostra o resumo rápido de teste')
  const widgets = await widgetsWindow(page)
  const card = widgets.locator('[data-widget="pin-demo"]')
  await expect(card).toContainText('Resumo rápido', { timeout: 60_000 })
  await expect(card.locator('[data-leaving="running"]')).toBeVisible()
  await widgets.mouse.move(0, 0)
  await waitForSettled(widgets, '[data-widget="pin-demo"]')
  await shootWidgets(widgets, 'card-pin-1-before')

  const pin = card.getByRole('button', { name: 'Fixar cartão' })
  const unpin = card.getByRole('button', { name: 'Soltar cartão' })
  await pin.click()
  await expect(card).toHaveAttribute('data-pinned', '')
  await expect(card.locator('[data-leaving]')).toHaveCount(0)
  await expect(unpin).toBeVisible()
  await waitForSettled(widgets, '[data-widget="pin-demo"]')
  await shootWidgets(widgets, 'card-pin-2-pinned')

  // Longer than its 20 s, with the pointer away: a pinned card does not leave.
  await widgets.mouse.move(0, 0)
  await page.waitForTimeout(25_000)
  await expect(card).toBeVisible()

  // Three new cards cannot push it out, not even with the board at its limit of three.
  for (const [ask, id, text] of [
    ['como foi minha semana de jogo?', 'week', 'Sua semana de jogo'],
    ['cadê meu teclado novo?', 'order', 'Teclado novo'],
    ['Celeste ou Hades, qual eu jogo?', 'games', 'Celeste ou Hades?'],
  ] as const) {
    await say(ask)
    await expect(widgets.locator(`[data-widget="${id}"]`)).toContainText(text, { timeout: 60_000 })
  }
  await expect(widgets.locator('[data-widget]')).toHaveCount(3)
  await expect(card).toBeVisible()
  await waitForSettled(widgets, '[data-widget="games"]')
  await shootWidgets(widgets, 'card-pin-3-survives-new-cards')

  await unpin.click()
  await expect(card.locator('[data-leaving]')).toHaveCount(1)
  await widgets.mouse.move(0, 0)
  await expect(card.locator('[data-leaving="running"]')).toBeVisible()
  await waitForSettled(widgets, '[data-widget="pin-demo"]')
  await shootWidgets(widgets, 'card-pin-4-after-unpin')
  await expect(card).toBeHidden({ timeout: 30_000 })

  writeArtifact('card-pin', {
    survivedExpiry: true,
    survivedEviction: true,
    barHiddenWhilePinned: true,
    leftAfterUnpin: true,
  })
})
