import type { Page } from '@playwright/test'
import { writeArtifact } from '../fixtures/artifact'
import { isHostMode } from '../fixtures/e2e-host'
import { stageBox } from '../fixtures/stage'
import { expect, test } from '../fixtures/tauri-app'
import { type Box, openWindowsDesktop, type WindowsDesktop } from '../fixtures/windows-desktop'

const COLOR = '4f7cac'
const TITLE = 'Mika'
/** Enough for a press to become a drag. */
const START = 12

type Point = { x: number; y: number }
type TestWindow = Window & {
  __mikaVrm?: unknown
  electronAPI: import('../../src/shared/electron-api-types').ElectronShellApi
}

/** Points along the four edges of a box. */
function edges(box: Box): Point[] {
  const steps = Array.from({ length: 21 }, (_, i) => i / 20)
  const [right, bottom] = [box.x + box.width - 1, box.y + box.height - 1]
  return steps.flatMap((part) => {
    const [x, y] = [box.x + (box.width - 1) * part, box.y + (box.height - 1) * part]
    return [{ x, y: box.y }, { x, y: bottom }, { x: box.x, y }, { x: right, y }]
  })
}

const clickThrough = (page: Page) => page.evaluate(() => document.body.dataset.clickThrough === 'true')

/** Goes there as a hand does, and waits for the window to decide whether the point is hers. */
async function pointAt(desktop: WindowsDesktop, page: Page, to: Point, hers: boolean): Promise<void> {
  await expect
    .poll(
      async () => {
        await desktop.move({ x: to.x + 1, y: to.y })
        await desktop.move(to)
        return clickThrough(page)
      },
      { timeout: 60_000 },
    )
    .toBe(!hers)
}

// The window itself, on the desktop of Windows: the other specs draw her page in Chromium, beside a blank window.
test('free stage on Windows: no rectangle on screen, clicks reach what is behind, and she stays where she is dragged', async ({ app }) => {
  test.skip(process.platform !== 'win32' || isHostMode, 'needs the WebView2 window of Windows')
  test.setTimeout(600_000)
  const page = await app.firstWindow()
  await expect.poll(() => page.evaluate(() => Boolean((window as unknown as TestWindow).__mikaVrm)), { timeout: 90_000 }).toBe(true)
  const stage = await stageBox(page)
  const desktop = await openWindowsDesktop(`#${COLOR}`)
  try {
    const screen = await desktop.screen()
    const start = await desktop.window(TITLE)
    expect(start).toMatchObject({ width: 880, height: 960, maximized: false })
    const onHer = (window: Box) => ({ x: window.x + stage.x + stage.width / 2, y: window.y + stage.y + stage.height * 0.45 })

    expect(new Set(await desktop.pixels(edges(start))), 'nothing is drawn where the window ends').toEqual(new Set([COLOR]))
    expect(await desktop.pixels([onHer(start)]), 'she is on screen').not.toEqual([COLOR])
    await desktop.shot('free-stage-windows-1.png')

    const reachesBehind = async (point: Point, hers: boolean) => {
      await pointAt(desktop, page, point, hers)
      await desktop.clicks()
      await desktop.press()
      await desktop.release()
      await new Promise((r) => setTimeout(r, 500))
      return (await desktop.clicks()).length > 0
    }
    expect(await reachesBehind({ x: start.x + 40, y: start.y + 40 }, false), 'the margin').toBe(true)
    expect(await reachesBehind({ x: start.x + stage.x + 12, y: start.y + stage.y + 130 }, false), 'the empty part of her area').toBe(true)
    expect(await reachesBehind(onHer(start), true), 'her body').toBe(false)

    const drag = async (name: string, to: Point) => {
      const before = await desktop.window(TITLE)
      const from = onHer(before)
      await pointAt(desktop, page, from, true)
      await desktop.press()
      // She is held from where the pointer is when the drag starts, and a CI machine takes a while to start it.
      const held = { x: from.x + START, y: from.y }
      await desktop.glide(from, held)
      await new Promise((r) => setTimeout(r, 1_500))
      await desktop.glide(held, to)
      await new Promise((r) => setTimeout(r, 500))
      await desktop.release()
      await new Promise((r) => setTimeout(r, 1_500))
      const after = await desktop.window(TITLE)
      await desktop.shot(`free-stage-windows-${name}.png`)
      expect(after, name).toMatchObject({ width: before.width, height: before.height, maximized: false })
      const off = Math.max(Math.abs(after.x - before.x - (to.x - from.x)), Math.abs(after.y - before.y - (to.y - from.y)))
      expect(off, `${name}: ${JSON.stringify({ before, from, to, after })}`).toBeLessThanOrEqual(START)
      return after
    }
    const middle = { x: screen.width / 2, y: screen.height / 2 }
    const places = {
      // Her head by the top of the screen: the margin of the window is above it.
      top: await drag('2-top', { x: middle.x, y: 300 }),
      topEdge: await drag('3-top-edge', { x: middle.x, y: 1 }),
      back: await drag('4-back', middle),
      leftEdge: await drag('5-left-edge', { x: 1, y: middle.y }),
      rightEdge: await drag('6-right-edge', { x: screen.width - 2, y: middle.y }),
      middle: await drag('7-middle', middle),
    }
    expect(places.top.y).toBeLessThan(0)

    // The corner, with the mouse of the system.
    const corner = await page.getByTestId('stage-grip').boundingBox()
    if (!corner) throw new Error('the corner has no box')
    const grip = { x: places.middle.x + corner.x + corner.width / 2, y: places.middle.y + corner.y + corner.height / 2 }
    // It only shows up with the pointer in her area.
    await pointAt(desktop, page, onHer(places.middle), true)
    await pointAt(desktop, page, grip, true)
    await desktop.press()
    await desktop.glide(grip, { x: grip.x + 60, y: grip.y + 40 })
    await desktop.release()
    const resized = { x: places.middle.x, y: places.middle.y, width: 940, height: 1000 }
    await expect.poll(() => desktop.window(TITLE)).toMatchObject(resized)
    await desktop.shot('free-stage-windows-8-resized.png')

    await page.evaluate(() => (window as unknown as TestWindow).electronAPI.runtime.saveSetting('app.freeStage', false))
    const framed = { x: resized.x + 240, y: resized.y + 160, width: 460, height: 680 }
    await expect.poll(() => desktop.window(TITLE), 'off: the same area, without the margin').toMatchObject(framed)
    writeArtifact('free-stage-windows', { screen, start, places, resized, framed })
  } finally {
    desktop.close()
  }
})
