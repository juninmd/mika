import type { Page } from '@playwright/test'
import type { ElectronShellApi } from '../../src/shared/electron-api-types'
import { artifactPath, writeArtifact } from '../fixtures/artifact'
import { clickDockButton } from '../fixtures/dock'
import { expect, test } from '../fixtures/tauri-app'
import { waitForUiIdle } from '../fixtures/settled'

type Bridge = Window & { electronAPI: ElectronShellApi }
type Size = { width: number; height: number }

const margin = (page: Page) => page.evaluate(() => (window as unknown as Bridge).electronAPI.shell.window?.getStage?.())

const savedStage = (page: Page) =>
  page.evaluate(async () => {
    const { config } = await (window as unknown as Bridge).electronAPI.runtime.getSettingsConfig()
    const app = (config as { app?: { stageWidth?: number; stageHeight?: number } }).app
    return { width: app?.stageWidth, height: app?.stageHeight }
  })

const stageBox = async (page: Page) => {
  const box = await page.locator('.stage').first().boundingBox()
  if (!box) throw new Error('the stage has no box')
  return box
}

/** The avatar is read a frame or two after the pointer moves: nudge it until the answer settles. */
async function clickThroughAt(page: Page, x: number, y: number, expected: boolean) {
  await expect
    .poll(async () => {
      await page.mouse.move(x + 1, y)
      await page.mouse.move(x, y)
      return page.evaluate(() => document.body.dataset.clickThrough === 'true')
    })
    .toBe(expected)
}

// The Chromium of the E2E host does not follow the native window: the test gives it the size the window took.
const follow = (page: Page, { width, height }: Size) => page.setViewportSize({ width, height })

test('free stage: the window gains a margin, only what is visible takes clicks, the corner resizes', async ({ app }) => {
  const main = await app.firstWindow()
  await main.waitForLoadState('domcontentloaded')
  await waitForUiIdle(main)
  const before = main.viewportSize() as Size
  expect(await margin(main)).toEqual({ bleedX: 0, bleedY: 0 })

  const settingsPromise = app.waitForEvent('window')
  await clickDockButton(main, 'Configurações')
  const settings = await settingsPromise
  await settings.waitForLoadState('domcontentloaded')
  await settings.getByRole('navigation', { name: /configura/i }).getByRole('button', { name: 'Sistema', exact: true }).click()
  await settings.locator('[role="tablist"]').getByRole('tab', { name: 'Resumo', exact: true }).first().click()
  const toggle = settings.getByRole('switch', { name: /Palco livre/i })
  await toggle.scrollIntoViewIfNeeded()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await settings.screenshot({ path: artifactPath('free-stage-1-settings.png') })

  await expect.poll(() => margin(main)).toEqual({ bleedX: 240, bleedY: 160 })
  await follow(main, { width: before.width + 480, height: before.height + 320 })
  await main.bringToFront()
  const stage = await stageBox(main)
  expect(stage, 'she keeps the area she had, with the margin around it').toEqual({ x: 240, y: 160, ...before })

  await main.waitForFunction(() => Boolean((window as unknown as { __mikaVrm?: unknown }).__mikaVrm))
  const middle = stage.x + stage.width / 2
  await clickThroughAt(main, middle, stage.y + stage.height * 0.45, false)
  await clickThroughAt(main, stage.x + 12, stage.y + stage.height * 0.2, true)
  await clickThroughAt(main, 30, 30, true)

  const grip = main.getByTestId('stage-grip')
  const corner = await grip.boundingBox()
  if (!corner) throw new Error('the corner has no box')
  const [x, y] = [corner.x + corner.width / 2, corner.y + corner.height / 2]
  // It shows up with the pointer in her area, and stays while the pointer rests on it.
  await expect
    .poll(async () => {
      await main.mouse.move(middle, stage.y + stage.height * 0.6)
      await main.mouse.move(x, y)
      return grip.evaluate((el) => el.matches(':hover'))
    })
    .toBe(true)
  await expect(grip).toHaveCSS('opacity', '1')
  await main.mouse.down()
  await main.mouse.move(x + 100, y + 60, { steps: 4 })
  const wanted = { width: before.width + 100, height: before.height + 60 }
  await follow(main, { width: wanted.width + 480, height: wanted.height + 320 })
  await main.screenshot({ path: artifactPath('free-stage-2-grip.png'), omitBackground: true })
  await main.mouse.up()
  await expect.poll(() => savedStage(main), { message: 'the size survives a restart' }).toEqual(wanted)

  await toggle.click()
  await expect.poll(() => margin(main)).toEqual({ bleedX: 0, bleedY: 0 })
  writeArtifact('free-stage', { before, margin: { bleedX: 240, bleedY: 160 }, clicks: { her: 'kept', emptyStage: 'through', margin: 'through' }, resizedTo: wanted })
})
