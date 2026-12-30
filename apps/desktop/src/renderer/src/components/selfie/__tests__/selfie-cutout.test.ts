import { describe, expect, it } from 'vitest'
import { PHOTO_HEIGHT, PHOTO_WIDTH } from '../scene-kit'
import { figureBox, framed } from '../selfie-cutout'

/** A transparent picture with the given alpha at the given points. */
function picture(width: number, height: number, points: [x: number, y: number, alpha: number][]) {
  const rgba = new Uint8ClampedArray(width * height * 4)
  for (const [x, y, alpha] of points) rgba[(y * width + x) * 4 + 3] = alpha
  return figureBox(rgba, width, height)
}

describe('figureBox', () => {
  it('finds her inside the picture and ignores the glow around her', () => {
    const corners: [number, number, number][] = [
      [3, 2, 255],
      [7, 9, 255],
    ]
    expect(picture(12, 12, [...corners, [0, 0, 20], [11, 11, 20]])).toEqual({ x: 3, y: 2, width: 5, height: 8 })
  })

  it('has nothing to photograph in an empty picture', () => {
    expect(picture(4, 4, [])).toBeNull()
  })
})

describe('framed', () => {
  it.each([
    ['a full body goes in from the hips up', { x: 10, y: 20, width: 400, height: 1600 }, 896],
    ['a mascot goes in whole', { x: 0, y: 0, width: 500, height: 520 }, 520],
    ['someone with wide open arms still fits', { x: 0, y: 0, width: 2000, height: 900 }, 900],
  ])('%s', (_name, figure, taken) => {
    const { from, to } = framed(figure)
    expect(from.height).toBeCloseTo(taken)
    expect(to.x).toBeGreaterThanOrEqual(0)
    expect(to.x + to.width).toBeLessThanOrEqual(PHOTO_WIDTH)
    expect(to.y).toBeGreaterThan(0)
    expect(to.y + to.height, 'she stands on the edge of the photo, not in the air').toBeCloseTo(PHOTO_HEIGHT)
    expect(to.width / to.height).toBeCloseTo(from.width / from.height)
  })
})
