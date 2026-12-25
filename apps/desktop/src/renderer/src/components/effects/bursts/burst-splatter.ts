import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, pick, slam } from './burst-kit'
import { paintSplash } from './splash-paint'
import { SPLATTER_LOOKS, type SplatterId, type SplatterLook } from './splatter-looks'

interface Splash {
  x: number
  y: number
  waits: number
  image: HTMLCanvasElement
}

interface Drop {
  x: number
  y: number
  toX: number
  toY: number
  radius: number
  color: string
  lands: number
  slides: number
}

interface Drip {
  x: number
  y: number
  width: number
  length: number
  speed: number
  waits: number
  color: string
}

interface Chunk {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  turn: number
  spin: number
  color: string
}

/** Colours that mix on the glass (paint) throw bigger splashes, later. */
const mixes = (look: SplatterLook) => look.colors.length > 1

function makeSplashes(look: SplatterLook, { x, y, unit }: BurstOrigin): Splash[] {
  const radius = unit * look.radius
  const main = { x, y, waits: 0, image: paintSplash(look, radius, look.streaks, look.colors[0]) }
  const around = Array.from({ length: look.satellites }, (_, i) => {
    const [angle, reach] = [(i / look.satellites) * Math.PI * 2 + rand(-0.4, 0.4), radius * rand(1.3, 2.7)]
    return {
      x: x + Math.cos(angle) * reach,
      y: y + Math.sin(angle) * reach,
      waits: rand(0.03, mixes(look) ? 0.4 : 0.12),
      image: paintSplash(look, radius * rand(0.16, mixes(look) ? 0.75 : 0.36), 3, pick(look.colors)),
    }
  })
  return [main, ...around]
}

function makeDrops(look: SplatterLook, { x, y, unit, density }: BurstOrigin): Drop[] {
  return Array.from({ length: Math.round(look.drops * density) }, () => {
    const [angle, reach] = [rand(0, Math.PI * 2), unit * look.radius * rand(0.9, 4.2)]
    return {
      x,
      y,
      toX: x + Math.cos(angle) * reach,
      toY: y + Math.sin(angle) * reach,
      radius: unit * rand(0.002, 0.013),
      color: pick([...look.colors, mixes(look) ? pick(look.colors) : look.dark]),
      lands: rand(0.09, 0.3),
      slides: Math.random() < 0.25 ? rand(4, 26) : 0,
    }
  })
}

function makeDrips(look: SplatterLook, { x, y, unit }: BurstOrigin): Drip[] {
  const radius = unit * look.radius
  return Array.from({ length: look.drips }, (_, i) => ({
    x: x + radius * rand(-0.85, 0.85),
    y: y + radius * rand(0.1, 0.6),
    width: unit * rand(0.007, 0.019),
    length: unit * rand(0.16, 0.5),
    speed: rand(0.35, 0.8),
    waits: 0.15 + i * 0.09,
    color: pick(look.colors),
  }))
}

function makeChunks(look: SplatterLook, { x, y, unit, density }: BurstOrigin): Chunk[] {
  return Array.from({ length: look.chunks.length ? Math.round(16 * density) : 0 }, () => {
    const [angle, speed] = [rand(-Math.PI, 0.3), unit * rand(0.5, 1.7)]
    return {
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size: unit * rand(0.012, 0.034),
      turn: rand(0, 6),
      spin: rand(-9, 9),
      color: pick(look.chunks),
    }
  })
}

/** Thin neck, heavy bead at the end. */
function drawDrip(
  ctx: CanvasRenderingContext2D,
  { x, y, width, length, speed, waits, color }: Drip,
  age: number,
  light: string,
): void {
  const run = easeOut((age - waits) * speed) * length
  if (run <= 0) return
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x - width * 0.8, y)
  ctx.quadraticCurveTo(x - width * 0.35, y + run * 0.5, x - width * 0.5, y + run)
  ctx.arc(x, y + run, width * 0.72, Math.PI, 0, true)
  ctx.quadraticCurveTo(x + width * 0.35, y + run * 0.5, x + width * 0.8, y)
  ctx.fill()
  ctx.fillStyle = light
  disc(ctx, x - width * 0.22, y + run - width * 0.1, width * 0.17)
}

function drawDrop(ctx: CanvasRenderingContext2D, drop: Drop, age: number): void {
  const flown = easeOut(age / drop.lands)
  const slid = Math.max(0, age - drop.lands) * drop.slides
  ctx.fillStyle = drop.color
  disc(ctx, drop.x + (drop.toX - drop.x) * flown, drop.y + (drop.toY - drop.y) * flown + slid, drop.radius)
}

function drawSplash(ctx: CanvasRenderingContext2D, { x, y, waits, image }: Splash, age: number, unit: number): void {
  if (age < waits) return
  const size = image.width * slam((age - waits) / 0.13)
  // Gravity takes the wet mass down the glass, slower and slower.
  const slump = 0.035 * easeOut((age - 0.4) / 3)
  ctx.drawImage(image, x - size / 2, y - size / 2 + slump * unit, size, size * (1 + slump))
}

function flyChunk(ctx: CanvasRenderingContext2D, chunk: Chunk, dt: number, gravity: number): void {
  chunk.vy += gravity * dt
  chunk.x += chunk.vx * dt
  chunk.y += chunk.vy * dt
  chunk.turn += chunk.spin * dt
  ctx.save()
  ctx.translate(chunk.x, chunk.y)
  ctx.rotate(chunk.turn)
  ctx.fillStyle = chunk.color
  ctx.beginPath()
  ctx.ellipse(0, 0, chunk.size, chunk.size * 0.55, 0, 0.2, Math.PI + 0.5)
  ctx.quadraticCurveTo(0, -chunk.size * 0.5, chunk.size, chunk.size * 0.1)
  ctx.fill()
  ctx.restore()
}

/** Something soft hitting the glass at speed: splash, flung drops, bouncing pieces and drips that run down. */
export function createSplatter(id: SplatterId, origin: BurstOrigin): Burst {
  const look: SplatterLook = SPLATTER_LOOKS[id]
  const splashes = makeSplashes(look, origin)
  const drops = makeDrops(look, origin)
  const drips = makeDrips(look, origin)
  const chunks = makeChunks(look, origin)
  let age = 0
  return {
    wet: true,
    step(ctx, dt) {
      age += dt
      ctx.save()
      ctx.globalAlpha = clamp01((look.seconds - age) / 0.9) * look.body
      for (const drip of drips) drawDrip(ctx, drip, age, look.light)
      for (const drop of drops) drawDrop(ctx, drop, age)
      for (const splash of splashes) drawSplash(ctx, splash, age, origin.unit)
      for (const chunk of chunks) flyChunk(ctx, chunk, dt, origin.unit * 3.4)
      ctx.restore()
      return age < look.seconds
    },
  }
}
