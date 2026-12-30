import { readFileSync } from 'node:fs'
import type { Locator, Page } from '@playwright/test'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { openHistory, sendChat } from '../fixtures/code-agent'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'

// She takes a photo of herself during a reply: it is drawn from the skin she wears, comes with the bubble, stays in
// the history, opens large, can be saved, and reaches whoever is talking to her from Telegram.
const OWNER = 4242
const CAFE = 'HOMOLOGA_SELFIE: manda uma foto sua num café'
const PHONE = 'HOMOLOGA_SELFIE_CELULAR: manda uma foto na praia'

/** The picture as painted: a frame that is there but black, or without her in it, has few colors. */
const seen = (photo: Locator) =>
  photo.evaluate(async (element) => {
    const image = element as HTMLImageElement
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = 60
    canvas.height = 80
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no 2d context')
    ctx.drawImage(image, 0, 0, 60, 80)
    const { data } = ctx.getImageData(0, 0, 60, 80)
    const colors = new Set<number>()
    for (let i = 0; i < data.length; i += 4) colors.add(((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4))
    return { width: image.naturalWidth, height: image.naturalHeight, colors: colors.size }
  })

async function connectTelegram(page: Page): Promise<void> {
  const opened = page.context().waitForEvent('page')
  await clickDockButton(page, 'Configurações')
  const settings = await opened
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByLabel('Abrir paleta de comandos').click()
  await settings.getByLabel('Buscar configurações').fill('Integrações')
  await settings.keyboard.press('Enter')
  const card = settings.getByTestId('bridge-telegram')
  await card.getByLabel('Token do bot').fill('1234:e2e-fake')
  await card.getByLabel(/^IDs/).fill(String(OWNER))
  await card.getByRole('switch', { name: 'Ligar ponte' }).click()
}

test('a photo of her comes with the reply, stays in the history, opens, is saved and reaches Telegram', async ({ app, llm }) => {
  test.setTimeout(300_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  const photoOf = (scene: string, pose: string) => ({ call: { name: 'selfie', args: { scene, pose, mood: 'happy' } } })
  llm.scriptTurn(CAFE, [photoOf('cafe', 'peace'), { reply: 'Olha eu aqui! Guardei um lugar pra você.' }])
  llm.scriptTurn(PHONE, [photoOf('beach', 'wave'), { reply: 'Queria você aqui na areia!' }])

  await sendChat(page, CAFE)
  const inBubble = page.getByTestId('selfie-photo').locator('img')
  await expect(inBubble).toBeVisible({ timeout: 90_000 })
  const small = await seen(inBubble)
  expect(small.width * 4, 'a portrait').toBe(small.height * 3)
  expect(small.colors, 'a real picture').toBeGreaterThan(60)
  await expect(page.getByText('Guardei um lugar pra você.').first()).toBeVisible({ timeout: 30_000 })
  await page.getByRole('button', { name: 'Fixar balão' }).click()
  await page.screenshot({ path: artifactPath('selfie-bubble.png') })

  const history = await openHistory(page)
  const kept = history.getByTestId('selfie-photo')
  await expect(kept).toHaveCount(1)
  await expect(kept.locator('img')).toBeVisible()
  await page.screenshot({ path: artifactPath('selfie-history.png') })

  await kept.click()
  const viewer = page.getByRole('dialog', { name: 'Selfie da Mika' })
  await expect(viewer.getByTestId('selfie-open')).toBeVisible()
  await expect(viewer.getByRole('button', { name: 'Fechar' })).toBeFocused()
  await page.screenshot({ path: artifactPath('selfie-open.png') })
  const saving = page.waitForEvent('download')
  await viewer.getByRole('button', { name: 'Salvar foto' }).click()
  const saved = await saving
  await saved.saveAs(artifactPath('selfie-saved.jpg'))
  expect(readFileSync(artifactPath('selfie-saved.jpg')).subarray(0, 3).toString('hex')).toBe('ffd8ff')

  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()
  await expect(history, 'Esc closed the photo, not the conversation under it').toBeVisible()
  await page.keyboard.press('Escape')

  await connectTelegram(page)
  const { telegram } = llm
  telegram.say(OWNER, PHONE)
  await expect.poll(() => telegram.phone.map((message) => message.text), { timeout: 90_000 }).toContain('Queria você aqui na areia!')
  expect(telegram.photos).toHaveLength(1)
  expect(telegram.photos[0].chat_id).toBe(String(OWNER))
  expect(telegram.photos[0].jpeg.subarray(0, 3).toString('hex')).toBe('ffd8ff')

  writeArtifact('selfie', { photo: small, savedAs: 'image/jpeg', sentToTelegram: telegram.photos.length })
})
