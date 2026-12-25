import { FX } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, easeOut, layer } from './burst-kit'

const SECONDS = 4.4
/** The broken pane holds for a moment before the loose pieces fall. */
const FALL_AT = 0.5
const SPOKES = 17
/** Distances of the cracks that cross the spokes, as a share of the window's shorter side. */
const RINGS = [0.05, 0.13, 0.25, 0.42, 0.68] as const

type Point = readonly [number, number]

interface Shard {
  points: readonly Point[]
  x: number
  y: number
  vx: number
  vy: number
  turn: number
  spin: number
  shine: number
  waits: number
}

/** Web of cracks: uneven spokes and the pieces between them. */
function crackWeb({ x, y, unit }: BurstOrigin): { spokes: Point[][]; cells: Point[][] } {
  const spokes = Array.from({ length: SPOKES }, (_, i) => {
    const angle = (i / SPOKES) * Math.PI * 2 + rand(-0.11, 0.11)
    const reach = [...RINGS, rand(1, 2)].map((ring) => ring * unit * rand(0.82, 1.18))
    return reach.map((r): Point => {
      const bent = angle + rand(-0.05, 0.05)
      return [x + Math.cos(bent) * r, y + Math.sin(bent) * r]
    })
  })
  const cells: Point[][] = []
  spokes.forEach((spoke, i) => {
    const next = spokes[(i + 1) % SPOKES]
    cells.push([[x, y], spoke[0], next[0]])
    for (let ring = 0; ring < 3; ring++) cells.push([spoke[ring], spoke[ring + 1], next[ring + 1], next[ring]])
  })
  return { spokes, cells }
}

function trace(g: CanvasRenderingContext2D, points: readonly Point[]): void {
  g.beginPath()
  for (const [px, py] of points) g.lineTo(px, py)
}

/** Each crack is a dark line with a bright one beside it: that is what makes it read as thick glass. */
function paintCracks(origin: BurstOrigin, spokes: Point[][], width: number, height: number): HTMLCanvasElement {
  const { canvas, g } = layer(width, height)
  if (!g) return canvas
  const line = Math.max(1, origin.unit * 0.0035)
  const lines: Point[][] = spokes.map((spoke) => [[origin.x, origin.y], ...spoke])
  for (let ring = 0; ring < RINGS.length; ring++) {
    spokes.forEach((spoke, i) => {
      if (Math.random() < 0.86 - ring * 0.1) lines.push([spoke[ring], spokes[(i + 1) % SPOKES][ring]])
    })
  }
  for (const [color, shift, weight, alpha] of [
    [FX.ink, 1.2, 1.5, 0.55],
    [FX.white, 0, 1, 0.95],
    [FX.sky, -0.9, 0.5, 0.7],
  ] as const) {
    g.strokeStyle = color
    g.globalAlpha = alpha
    lines.forEach((points, i) => {
      g.lineWidth = line * weight * (i < SPOKES ? 1 : 0.7)
      g.save()
      g.translate(shift * line, shift * line)
      trace(g, points)
      g.stroke()
      g.restore()
    })
  }
  return canvas
}

function shardsOf(origin: BurstOrigin, cells: Point[][]): Shard[] {
  return cells.map((points) => {
    const [cx, cy] = [0, 1].map((axis) => points.reduce((sum, p) => sum + p[axis], 0) / points.length)
    const away = Math.atan2(cy - origin.y, cx - origin.x)
    const force = origin.unit * rand(0.05, 0.32)
    return {
      points: points.map(([px, py]): Point => [px - cx, py - cy]),
      x: cx,
      y: cy,
      vx: Math.cos(away) * force,
      vy: Math.sin(away) * force - origin.unit * 0.12,
      turn: 0,
      spin: rand(-3.4, 3.4),
      shine: rand(0.06, 0.34),
      waits: FALL_AT + rand(0, 0.55),
    }
  })
}

/** Her fist lands on the inside of the screen: it cracks, holds its breath and the pieces fall. */
export function createGlass(origin: BurstOrigin): Burst {
  const { unit } = origin
  const { spokes, cells } = crackWeb(origin)
  const shards = shardsOf(origin, cells)
  let cracks: HTMLCanvasElement | null = null
  let age = 0

  const drawShard = (ctx: CanvasRenderingContext2D, shard: Shard, dt: number) => {
    const loose = age > shard.waits
    if (loose) {
      shard.vy += unit * 2.6 * dt
      shard.x += shard.vx * dt
      shard.y += shard.vy * dt
      shard.turn += shard.spin * dt
    }
    ctx.save()
    ctx.translate(shard.x, shard.y)
    ctx.rotate(shard.turn)
    trace(ctx, shard.points)
    ctx.closePath()
    // The glint sweeps across the piece as it tumbles.
    const glint = shard.shine + (loose ? Math.abs(Math.sin(shard.turn * 2.2)) * 0.4 : 0)
    ctx.globalAlpha = glint
    ctx.fillStyle = shard.shine > 0.2 ? FX.white : FX.waterLight
    ctx.fill()
    ctx.globalAlpha = loose ? 0.95 : 0.25
    ctx.strokeStyle = FX.white
    ctx.lineWidth = Math.max(1, unit * 0.0025)
    ctx.stroke()
    ctx.restore()
  }

  return {
    step(ctx, dt, width, height) {
      age += dt
      cracks ??= paintCracks(origin, spokes, width, height)
      const reach = Math.hypot(width, height) * easeOut(age / 0.16)
      ctx.save()
      ctx.globalAlpha = clamp01((SECONDS - age) / 1.1)
      ctx.save()
      // The cracks run outward from the knuckles instead of showing up all at once.
      ctx.beginPath()
      ctx.arc(origin.x, origin.y, reach, 0, Math.PI * 2)
      ctx.clip()
      ctx.drawImage(cracks, 0, 0)
      ctx.restore()
      for (const shard of shards) if (shard.y < height + unit * 0.4) drawShard(ctx, shard, dt)
      ctx.restore()
      return age < SECONDS
    },
  }
}
