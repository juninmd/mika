import type { Locator, Page } from '@playwright/test'

/** Her area in the avatar window. The window is larger by the see-through margin of the free stage. */
export async function stageBox(page: Page) {
  const box = await page.locator('.stage').first().boundingBox()
  if (!box) throw new Error('the stage has no box')
  return box
}

/** A point of her area in window pixels; the middle of it by default, which is her body. */
export async function onStage(page: Page, xFrac = 0.5, yFrac = 0.5) {
  const box = await stageBox(page)
  return { x: box.x + box.width * xFrac, y: box.y + box.height * yFrac }
}

/** Can a person see it? A hidden dock is still inside the window: it slides into the margin and fades out. */
export const isSeen = (locator: Locator): Promise<boolean> =>
  locator.evaluate((el) => {
    const box = el.getBoundingClientRect()
    const inside = box.bottom > 0 && box.right > 0 && box.top < innerHeight && box.left < innerWidth
    return inside && el.checkVisibility({ opacityProperty: true })
  })
