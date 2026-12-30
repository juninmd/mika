/** Skins that are not a 3D model: the picture there is of them, placed in the photo like a person in front of a lens. */
import { newCanvas, PHOTO_HEIGHT, PHOTO_WIDTH } from './scene-kit'

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** A full body is this much taller than wide; what is closer to a square is a mascot, and goes in whole. */
const FULL_BODY = 1.5
/** From the top of the head to the hips. */
const HALF_BODY = 0.56
const FACES_WIDTH = 0.92
const FACES_HEIGHT = 0.86
/** Fainter than this is glow or shadow, not her. */
const SOLID = 40

/** Where the figure is, in an RGBA buffer; `null` when there is nothing to photograph. */
export function figureBox(rgba: Uint8ClampedArray, width: number, height: number): Box | null {
  let [left, top, right, bottom] = [width, height, -1, -1]
  for (let at = 3; at < rgba.length; at += 4) {
    if ((rgba[at] ?? 0) < SOLID) continue
    const x = ((at - 3) / 4) % width
    const y = Math.floor((at - 3) / 4 / width)
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = y
  }
  return right < 0 ? null : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }
}

/** The part of the figure in the photo and where it goes: standing on the bottom edge, as large as it fits. */
export function framed(figure: Box): { from: Box; to: Box } {
  const tall = figure.height / figure.width > FULL_BODY
  const from = tall ? { ...figure, height: figure.height * HALF_BODY } : figure
  const scale = Math.min((PHOTO_WIDTH * FACES_WIDTH) / from.width, (PHOTO_HEIGHT * FACES_HEIGHT) / from.height)
  const width = from.width * scale
  const height = from.height * scale
  return { from, to: { x: (PHOTO_WIDTH - width) / 2, y: PHOTO_HEIGHT - height, width, height } }
}

export function cutOut(picture: CanvasImageSource, width: number, height: number, pixelated: boolean) {
  const [whole, wholeCtx] = newCanvas(width, height)
  wholeCtx.drawImage(picture, 0, 0, width, height)
  const figure = figureBox(wholeCtx.getImageData(0, 0, width, height).data, width, height)
  if (!figure) throw new Error('the avatar is not on screen')
  const { from, to } = framed(figure)
  const [photo, ctx] = newCanvas(PHOTO_WIDTH, PHOTO_HEIGHT)
  ctx.imageSmoothingEnabled = !pixelated
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(whole, from.x, from.y, from.width, from.height, to.x, to.y, to.width, to.height)
  return photo
}
