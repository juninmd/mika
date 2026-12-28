import type { Locator, Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { expect, test } from '../fixtures/tauri-app'
import { shootWidgets, widgetsWindow } from '../fixtures/widgets-window'

// The cards of everyday talk: what the owner ticks, answers, flips and starts really happens, and what
// they ticked reaches the model.
type Runtime = { sendChatMessage(text: string): Promise<{ content: string }> }

const say = (page: Page, words: string) =>
  page.evaluate((text) => {
    void (window as unknown as { electronAPI: { runtime: Runtime } }).electronAPI.runtime.sendChatMessage(text)
  }, words)

test('the cards of a trip, a study session, games, code and shopping work under the pointer', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const close = (card: Locator) => card.getByRole('button', { name: 'Fechar cartão' }).click()

  await say(page, 'me ajuda com a viagem de teste')
  const widgets = await widgetsWindow(page)
  const open = async (id: string) => {
    const card = widgets.locator(`[data-widget="${id}"]`)
    await expect(card).toBeVisible({ timeout: 60_000 })
    return card
  }

  // 1. The checklist starts with what the card says is done, and the button sends what is ticked now.
  const trip = await open('trip')
  await expect(trip).toContainText('Parcialmente nublado · sensação de 32°')
  await expect(trip.getByRole('img', { name: 'Tempestade' })).toBeVisible()
  await expect(trip.locator('[data-marked]')).toHaveText(['5', '12'])
  await expect(trip).toContainText('janeiro de 2027')
  // The scroll bar of Linux covers the last 12 pixels, and this card is taller than the window.
  const dismiss = await trip.getByRole('button', { name: 'Fechar cartão' }).boundingBox()
  expect((dismiss?.x ?? 0) + (dismiss?.width ?? 0)).toBeLessThanOrEqual(360 - 12)
  const bag = trip.locator('button[aria-pressed]')
  await expect(trip.locator('button[aria-pressed="true"]')).toHaveText(['Documento'])
  await bag.filter({ hasText: 'Carregador' }).click()
  await bag.filter({ hasText: 'Documento' }).click()
  await expect(trip).toContainText('1/3')
  await shootWidgets(widgets, 'widget-everyday-1-trip')
  const sent = llm.requests.length
  await trip.getByRole('button', { name: 'O que falta?' }).click()
  const answer = () => JSON.stringify(llm.requests.slice(sent))
  await expect.poll(answer, { message: 'what is ticked reaches the model' }).toMatch(/packed[^}]*Carregador/)
  expect(answer()).not.toMatch(/packed[^}]*Documento/)
  await close(trip)

  // 2. The timer runs, stops and starts over; a wrong answer is told apart from the right one.
  await say(page, 'bora estudar japonês?')
  const study = await open('study')
  const timer = study.getByRole('timer')
  await expect(timer).toContainText('25:00')
  await study.getByRole('button', { name: 'Iniciar' }).click()
  await expect(timer).toContainText(/24:5\d/)
  await study.getByRole('button', { name: 'Pausar' }).click()
  const paused = await timer.innerText()
  await widgets.waitForTimeout(1500)
  expect(await timer.innerText(), 'it stays where it stopped').toBe(paused)
  await study.getByRole('button', { name: /猫/ }).click()
  await expect(study).toContainText('gato (neko)')
  await study.getByRole('button', { name: 'Próximo' }).click()
  await expect(study).toContainText('犬')
  await expect(study).not.toContainText('cachorro')
  await study.getByRole('button', { name: 'すみません' }).click()
  await expect(study.getByRole('status')).toHaveText('A resposta certa era: ありがとう Lê-se "arigatou".')
  await expect(study.getByRole('button', { name: 'ありがとう' })).toBeDisabled()
  await shootWidgets(widgets, 'widget-everyday-2-study')
  await study.getByRole('button', { name: 'Recomeçar' }).click()
  await expect(timer).toContainText('25:00')
  await close(study)

  // 3. Figures: the small slices are together and the shares add up.
  await say(page, 'como está o meu ano nos jogos?')
  const gaming = await open('gaming')
  await expect(gaming).toContainText('3×2')
  await expect(gaming.locator('figure li')).toHaveText([/RPG.*50%/, /Plataforma.*25%/, /Corrida.*13%/, /Puzzle.*6%/, /Outros15 h6%/])
  await expect(gaming.getByRole('meter', { name: 'Placa de vídeo' })).toHaveAttribute('value', '71')
  await expect(gaming.getByRole('row', { name: 'noite 2 1 2 1,5 3 5 1' })).toBeVisible()
  await expect(gaming.locator('ol > li').first()).toContainText("1Baldur's Gate 3")
  await shootWidgets(widgets, 'widget-everyday-3-gaming')
  await close(gaming)

  // 4. Code.
  await say(page, 'o que mudou no meu projeto de teste?')
  const code = await open('code')
  await expect(code.locator('pre')).toContainText('+  return points >= 12')
  await expect(code.locator('li[title]')).toHaveText(['src/', 'ui/', 'board.tsx', 'score.ts', 'README.md'])
  await expect(code.locator('kbd')).toHaveText(['Ctrl', 'Shift', 'P', 'F5'])
  await expect(code).toContainText('#7FC8B5')
  await shootWidgets(widgets, 'widget-everyday-4-code')
  await close(code)

  // 5. Shopping.
  await say(page, 'vale a pena esse fone de teste?')
  const shopping = await open('shopping')
  await expect(shopping.locator('del')).toHaveText('R$ 399,90')
  await expect(shopping.locator('section')).toHaveText(['PrósBateria de 40 hLeve', 'ContrasMicrofone fracoSem estojo'])
  await shopping.getByRole('button', { name: 'Ver a garantia' }).click()
  await expect(shopping, 'a list with nowhere to keep the ticks still takes them').toContainText('1/2')
  await shootWidgets(widgets, 'widget-everyday-5-shopping')

  writeArtifact('widget-everyday', { tickedReachedTheModel: ['Carregador'], timerPausedAt: paused, wrongAnswerExplained: true })
})
