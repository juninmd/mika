/** Puts her picture, cut out on a clear canvas, into the place: background, light, air and lens. */
import {
  PHOTO_HEIGHT as H,
  halo,
  type Layer,
  newCanvas,
  rect,
  type SelfieScene,
  soften,
  through,
  PHOTO_WIDTH as W,
} from './scene-kit'

/** mulberry32: the whole photo comes out of one number. */
export function seeded(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Her colours in the light of the place, with the shape of the cut-out untouched. */
function lit(subject: HTMLCanvasElement, { air, key, side }: SelfieScene['light']): HTMLCanvasElement {
  const [canvas, ctx] = newCanvas(W, H)
  ctx.drawImage(subject, 0, 0, W, H)
  through(ctx, 0.65, 'multiply', () => rect(ctx, air, 0, 0, W, H))
  const lamp = ctx.createLinearGradient(side < 0 ? 0 : W, 0, side < 0 ? W : 0, H * 0.25)
  lamp.addColorStop(0, `${key}80`)
  lamp.addColorStop(0.55, `${key}00`)
  through(ctx, 1, 'soft-light', () => rect(ctx, lamp, 0, 0, W, H))
  through(ctx, 1, 'destination-in', () => ctx.drawImage(subject, 0, 0, W, H))
  return canvas
}

function lens({ ctx }: Layer, { key, side }: SelfieScene['light']): void {
  halo(ctx, key, side < 0 ? 0 : W, 0, W * 0.95, 0.16)
  const edge = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.36, W / 2, H * 0.46, H * 0.82)
  edge.addColorStop(0, '#0000')
  edge.addColorStop(1, '#140a2466')
  rect(ctx, edge, 0, 0, W, H)
}

export function develop(subject: HTMLCanvasElement, scene: SelfieScene, random: () => number): HTMLCanvasElement {
  const [far, farCtx] = newCanvas(W, H)
  scene.paint({ ctx: farCtx, random })
  const [photo, ctx] = newCanvas(W, H)
  const layer: Layer = { ctx, random }
  ctx.drawImage(soften(far, scene.blur), 0, 0)
  scene.lights?.(layer)
  ctx.drawImage(lit(subject, scene.light), 0, 0)
  if (scene.front) {
    const [near, nearCtx] = newCanvas(W, H)
    scene.front({ ctx: nearCtx, random })
    ctx.drawImage(soften(near, 2), 0, 0)
  }
  lens(layer, scene.light)
  return photo
}
