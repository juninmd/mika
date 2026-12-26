import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { enableShellChrome } from '../fixtures/shell-chrome'
import { callE2eHook, expect, test } from '../fixtures/tauri-app'

const FIRST = 'Terminei de organizar a sua lista de jogos.'
const OWN_LINE =
  'E aquele Metal Gear Rising, saiu do papel ou ainda tá só na lista de desejos? Quero saber se já tem alguma lâmina afiada nesse save.'

// Resting the pointer on the bubble used to insert the previous messages above the reply, and the bubble
// also follows her head: either way the answer buttons slid away from under the click.
test('the answer buttons stay under the pointer', async ({ app }) => {
  test.setTimeout(120_000)
  const page = await app.firstWindow()
  await page.waitForLoadState('domcontentloaded')
  await expect.poll(() => page.evaluate(() => Boolean(window.__mikaVrm)), { timeout: 60_000 }).toBe(true)
  await enableShellChrome(page)
  await page.evaluate(() => window.__mikaVrm!.setIdleEnabled(false))

  const say = (content: string, topic?: string) =>
    callE2eHook(page, 'publish-event', {
      eventKey: 'chat:assistant-message',
      payload: { content, timestamp: Date.now(), topic },
    })
  await say(FIRST)
  await expect(page.locator('.hud-halo').filter({ hasText: FIRST })).toBeVisible()
  await say(OWN_LINE, 'game')
  const reply = page.locator('.hud-halo').filter({ hasText: OWN_LINE })
  const later = page.getByRole('button', { name: 'Agora não' })
  await expect(later).toBeVisible()
  // The bubble settles with a spring; measure once it stopped, and reach it before its reading time ends
  // (a screenshot here takes seconds on a software renderer).
  await page.waitForTimeout(800)
  const before = await later.boundingBox()
  const textBefore = await reply.boundingBox()
  if (!before || !textBefore) throw new Error('the bubble has no box')

  // Raw mouse on the spot the button had at rest: `click()` would chase a moving button.
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.waitForTimeout(400)
  const resting = await later.boundingBox()
  await page.evaluate(() => window.__mikaVrm!.playAction('sitting'))
  await page.waitForTimeout(3_000)
  const hovered = await later.boundingBox()
  await page.screenshot({ path: artifactPath('bubble-timing-1-hovered.png') })
  writeArtifact('bubble-timing-hover', { before, resting, hovered })
  expect(resting, 'resting the pointer moves nothing').toEqual(before)
  expect(hovered, 'nor does her sitting down').toEqual(before)
  await page.mouse.down()
  await page.mouse.up()
  await expect(page.getByText('Anotado')).toBeVisible()
  await page.screenshot({ path: artifactPath('bubble-timing-2-saved.png') })

  const previous = page.getByRole('button', { name: 'Mensagens anteriores' })
  await previous.click()
  await expect(previous).toHaveAttribute('aria-expanded', 'true')
  await expect(page.getByText(FIRST)).toBeVisible()
  await page.screenshot({ path: artifactPath('bubble-timing-3-previous-open.png') })
  await previous.click()
  await expect(page.getByText(FIRST)).toBeHidden()

  await page.mouse.move(4, 4)
  await expect
    .poll(async () => Math.abs(((await reply.boundingBox())?.y ?? textBefore.y) - textBefore.y), {
      message: 'released, it follows her head again',
    })
    .toBeGreaterThan(6)
  const topicTiming = await page.evaluate(async () => {
    type Api = { runtime: { getSettingsConfig(): Promise<{ config: { character?: { topicTiming?: unknown } } }> } }
    const { runtime } = (window as unknown as { electronAPI: Api }).electronAPI
    return (await runtime.getSettingsConfig()).config.character?.topicTiming
  })
  expect(topicTiming).toEqual({ game: 1 })
  writeArtifact('bubble-timing-hover', { before, resting, hovered, topicTiming })
})
