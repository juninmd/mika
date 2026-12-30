/** Brushes of the places behind a selfie. Every shape is in the pixels of the photo. */
export const PHOTO_WIDTH = 900
export const PHOTO_HEIGHT = 1200

export type Brush = CanvasRenderingContext2D
type Stops = readonly (readonly [at: number, color: string])[]

/** One layer of the photo. `random` is seeded by the photo, so no two shots share the same lights. */
export interface Layer {
  readonly ctx: Brush
  readonly random: () => number
}

export interface SelfieScene {
  /** What is far: painted sharp, then thrown out of focus by `blur` pixels. */
  paint: (layer: Layer) => void
  blur: number
  /** Points of light, which a lens turns into clean discs instead of a smudge. */
  lights?: (layer: Layer) => void
  /** What floats between her and the lens. */
  front?: (layer: Layer) => void
  /** `air` multiplies her colours, `key` lights her from `side` (-1 left, 1 right), `rim` draws her edge. */
  light: { air: string; key: string; side: -1 | 1; rim: string }
}

export function newCanvas(width: number, height: number): [HTMLCanvasElement, Brush] {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('2d canvas unavailable')
  ctx.imageSmoothingQuality = 'high'
  return [canvas, ctx]
}

export function vertical(ctx: Brush, stops: Stops, from = 0, to = PHOTO_HEIGHT): CanvasGradient {
  const gradient = ctx.createLinearGradient(0, from, 0, to)
  for (const [at, color] of stops) gradient.addColorStop(at, color)
  return gradient
}

export function rect(ctx: Brush, paint: string | CanvasGradient, x: number, y: number, w: number, h: number, r = 0) {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

export function backdrop(ctx: Brush, stops: Stops, from = 0, to = PHOTO_HEIGHT): void {
  rect(ctx, vertical(ctx, stops, from, to), 0, from, PHOTO_WIDTH, to - from)
}

export function shape(ctx: Brush, paint: string | CanvasGradient, points: readonly (readonly [number, number])[]) {
  ctx.fillStyle = paint
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.closePath()
  ctx.fill()
}

export function disc(ctx: Brush, paint: string | CanvasGradient, x: number, y: number, r: number, squash = 1): void {
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.ellipse(x, y, r, r * squash, 0, 0, Math.PI * 2)
  ctx.fill()
}

export function line(ctx: Brush, color: string, width: number, points: readonly (readonly [number, number])[]): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.stroke()
}

/** Runs `draw` with the layer see-through and, for light, added to what is below. */
export function through(ctx: Brush, alpha: number, blend: GlobalCompositeOperation, draw: () => void): void {
  ctx.save()
  ctx.globalAlpha *= alpha
  ctx.globalCompositeOperation = blend
  draw()
  ctx.restore()
}

/** Light around a lamp or a sign. */
export function halo(ctx: Brush, color: string, x: number, y: number, r: number, alpha = 1): void {
  through(ctx, alpha, 'lighter', () => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, r)
    gradient.addColorStop(0, color)
    gradient.addColorStop(0.35, `${color}66`)
    gradient.addColorStop(1, `${color}00`)
    rect(ctx, gradient, x - r, y - r, r * 2, r * 2)
  })
}

export const between = (random: () => number, low: number, high: number): number => low + (high - low) * random()
export const pick = <T>(random: () => number, list: readonly T[]): T =>
  list[Math.floor(random() * list.length) % list.length] as T

interface Area {
  x: readonly [number, number]
  y: readonly [number, number]
}
export const EVERYWHERE: Area = { x: [0, PHOTO_WIDTH], y: [0, PHOTO_HEIGHT] }

/** Runs `draw` at `count` random points of `area`. */
export function scatter(
  { random }: Layer,
  count: number,
  area: Area,
  draw: (x: number, y: number, random: () => number) => void,
): void {
  for (let i = 0; i < count; i++) draw(between(random, ...area.x), between(random, ...area.y), random)
}

/** Lamps far behind her, as a wide-open lens shows them. */
export function bokeh(
  layer: Layer,
  colors: readonly string[],
  count: number,
  area: Area,
  [small, big]: readonly [number, number] = [14, 46],
): void {
  const { ctx } = layer
  scatter(layer, count, area, (x, y, random) => {
    const r = between(random, small, big)
    const color = pick(random, colors)
    through(ctx, between(random, 0.16, 0.42), 'lighter', () => {
      disc(ctx, color, x, y, r)
      ctx.strokeStyle = color
      ctx.lineWidth = Math.max(1.5, r * 0.07)
      ctx.stroke()
    })
  })
}

/** Something small close to the lens (petal, snow, confetti): soft, tumbling, out of the way of her face. */
export function drift(
  layer: Layer,
  count: number,
  [small, big]: readonly [number, number],
  draw: (ctx: Brush, size: number, random: () => number) => void,
): void {
  const { ctx } = layer
  scatter(layer, count, EVERYWHERE, (x, y, random) => {
    const overFace = Math.abs(x - PHOTO_WIDTH / 2) < 230 && y > 180 && y < 820
    if (overFace) return
    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(random() * Math.PI * 2)
    draw(ctx, between(random, small, big), random)
    ctx.restore()
  })
}

/** Out of focus without `ctx.filter`, which the WebKit of macOS and Linux does not have. */
export function soften(source: HTMLCanvasElement, blur: number): HTMLCanvasElement {
  if (blur <= 0) return source
  let image = source
  // Halving and doubling with bilinear filtering is a blur; small steps keep it from turning blocky.
  const halvings = Math.max(1, Math.round(Math.log2(blur)))
  const sizes = Array.from({ length: halvings }, (_, i) => 2 ** (i + 1))
  for (const divide of [...sizes, ...sizes.slice(0, -1).reverse(), 1]) {
    const [canvas, ctx] = newCanvas(source.width / divide, source.height / divide)
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
    image = canvas
  }
  return image
}

export function stars(layer: Layer, count: number, below: number): void {
  scatter(layer, count, { x: [0, PHOTO_WIDTH], y: [0, below] }, (x, y, random) =>
    through(layer.ctx, between(random, 0.35, 1), 'source-over', () =>
      disc(layer.ctx, pick(random, ['#ffffff', '#dbe6ff', '#ffeecb']), x, y, between(random, 1.2, 3.8)),
    ),
  )
}

/** A line of hills or treetops from side to side: `bump` is how rough it is. */
export function ridge(
  { ctx, random }: Layer,
  paint: string | CanvasGradient,
  y: number,
  bump: number,
  step: number,
): void {
  const top: [number, number][] = []
  for (let x = -step; x <= PHOTO_WIDTH + step; x += step) top.push([x, y + between(random, -bump, bump)])
  ctx.fillStyle = paint
  ctx.beginPath()
  ctx.moveTo(-step, PHOTO_HEIGHT)
  top.forEach(([x, at], i) => {
    const [px, py] = top[i - 1] ?? [x, at]
    ctx.quadraticCurveTo(px, py, (px + x) / 2, (py + at) / 2)
  })
  ctx.lineTo(PHOTO_WIDTH + step, PHOTO_HEIGHT)
  ctx.fill()
}
