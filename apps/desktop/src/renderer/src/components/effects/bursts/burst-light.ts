import { FX, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, layer } from './burst-kit'

/** Soft-edged light that swells and dies once: never a strobe. */
function flash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
): void {
  if (alpha <= 0 || radius <= 0) return
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius)
  light.addColorStop(0, withAlpha(FX.white, alpha))
  light.addColorStop(0.35, withAlpha(color, alpha * 0.75))
  light.addColorStop(1, withAlpha(color, 0))
  ctx.fillStyle = light
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

function ring(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, width: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = Math.max(0.5, width)
  ctx.beginPath()
  ctx.arc(x, y, Math.max(0, radius), 0, Math.PI * 2)
  ctx.stroke()
}

interface Spark {
  angle: number
  speed: number
  size: number
  life: number
  color: string
}

const sparks = (count: number, unit: number, colors: readonly string[]): Spark[] =>
  Array.from({ length: count }, (_, i) => ({
    angle: rand(0, Math.PI * 2),
    speed: unit * rand(0.35, 1.5),
    size: unit * rand(0.003, 0.009),
    life: rand(0.5, 1.3),
    color: colors[i % colors.length],
  }))

function drawSparks(
  ctx: CanvasRenderingContext2D,
  list: Spark[],
  { x, y, unit }: BurstOrigin,
  age: number,
  lift: number,
): void {
  for (const spark of list) {
    const t = age / spark.life
    if (t >= 1) continue
    const reach = spark.speed * easeOut(t) * 0.8
    const tail = reach - spark.speed * 0.09 * (1 - t)
    const [cos, sin] = [Math.cos(spark.angle), Math.sin(spark.angle)]
    const drift = lift * unit * t * t
    ctx.globalAlpha = 1 - t
    ctx.strokeStyle = spark.color
    ctx.lineWidth = spark.size * (1 - t * 0.6)
    ctx.beginPath()
    ctx.moveTo(x + cos * tail, y + sin * tail - drift)
    ctx.lineTo(x + cos * reach, y + sin * reach - drift)
    ctx.stroke()
  }
  ctx.globalAlpha = 1
}

const ENERGY_SECONDS = 1.9
/** The beam reaches the lens: light, two shock rings and arcs crawling away. */
export function createEnergy(origin: BurstOrigin): Burst {
  const { x, y, unit, density } = origin
  const list = sparks(Math.round(90 * density), unit, [FX.bolt, FX.sky, FX.water])
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const reach = Math.hypot(width, height)
      ctx.save()
      ctx.lineCap = 'round'
      flash(ctx, x, y, reach * easeOut(age / 0.35), FX.sky, 0.92 * (1 - clamp01((age - 0.12) / 0.9)))
      for (const [waits, share] of [
        [0, 1],
        [0.12, 0.7],
      ]) {
        const t = clamp01((age - waits) / 1)
        if (t <= 0 || t >= 1) continue
        ctx.globalAlpha = (1 - t) * 0.95
        ring(ctx, x, y, reach * share * easeOut(t), unit * 0.05 * (1 - t), FX.sky)
        ring(ctx, x, y, reach * share * easeOut(t) * 0.97, unit * 0.016 * (1 - t), FX.white)
      }
      ctx.globalAlpha = 1
      drawSparks(ctx, list, origin, age, 0)
      ctx.restore()
      return age < ENERGY_SECONDS
    },
  }
}

const FIRE_SECONDS = 3.4
/** The fireball bursts: flames roll outward, embers rise and a scorch mark stays on the glass. */
export function createFire(origin: BurstOrigin): Burst {
  const { x, y, unit, density } = origin
  const embers = sparks(Math.round(80 * density), unit, [FX.lemon, FX.orange, FX.flame])
  const tongues = Array.from({ length: Math.round(46 * density) + 12 }, () => ({
    angle: rand(0, Math.PI * 2),
    reach: unit * rand(0.08, 0.5),
    size: unit * rand(0.06, 0.17),
    waits: rand(0, 0.16),
    life: rand(0.45, 1),
  }))
  const size = unit * 0.95
  const scorch = layer(size, size)
  if (scorch.g) {
    for (let i = 0; i < 60; i++) {
      const [angle, reach] = [rand(0, Math.PI * 2), rand(0, size * 0.3)]
      const [sx, sy] = [size / 2 + Math.cos(angle) * reach, size / 2 + Math.sin(angle) * reach]
      const radius = size * rand(0.05, 0.17)
      const soot = scorch.g.createRadialGradient(sx, sy, 0, sx, sy, radius)
      soot.addColorStop(0, withAlpha(FX.soot, 0.22))
      soot.addColorStop(1, withAlpha(FX.soot, 0))
      scorch.g.fillStyle = soot
      scorch.g.fillRect(0, 0, size, size)
    }
  }
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      ctx.save()
      ctx.lineCap = 'round'
      ctx.globalAlpha = clamp01(age / 0.2) * clamp01((FIRE_SECONDS - age) / 1.2)
      ctx.drawImage(scorch.canvas, x - size / 2, y - size / 2)
      ctx.globalAlpha = 1
      flash(ctx, x, y, Math.hypot(width, height) * 0.8 * easeOut(age / 0.3), FX.orange, 0.85 * (1 - clamp01(age / 0.7)))
      // Cooling colours from the back to the front: red outside, yellow heart.
      for (const [color, share] of [
        [FX.flame, 1],
        [FX.orange, 0.72],
        [FX.lemon, 0.45],
        [FX.flameCore, 0.22],
      ] as const) {
        ctx.fillStyle = color
        for (const tongue of tongues) {
          const t = (age - tongue.waits) / tongue.life
          if (t <= 0 || t >= 1) continue
          const reach = tongue.reach * easeOut(t)
          const rise = unit * 0.22 * t * t
          disc(
            ctx,
            x + Math.cos(tongue.angle) * reach,
            y + Math.sin(tongue.angle) * reach - rise,
            tongue.size * share ** (1 + t * 2.5) * (0.4 + easeOut(t)) * (1 - t ** 2),
          )
        }
      }
      ctx.globalAlpha = 1
      drawSparks(ctx, embers, origin, age, 0.35)
      ctx.restore()
      return age < FIRE_SECONDS
    },
  }
}

const LIGHTNING_SECONDS = 1.3
/** Forked bolt from the top of the window down to her hand, and one flash that dies out. */
export function createLightning({ x, y, unit }: BurstOrigin): Burst {
  const fork = (fromX: number, fromY: number, toX: number, toY: number, steps: number): [number, number][] =>
    Array.from({ length: steps + 1 }, (_, i) => {
      const t = i / steps
      const loose = i === 0 || i === steps ? 0 : unit * 0.07
      return [fromX + (toX - fromX) * t + rand(-loose, loose), fromY + (toY - fromY) * t + rand(-loose, loose) * 0.4]
    })
  const trunk = fork(x + rand(-0.2, 0.2) * unit, -10, x, y, 9)
  const bolts = [trunk]
  for (const at of [3, 5, 6, 8]) {
    const [bx, by] = trunk[at]
    bolts.push(fork(bx, by, bx + rand(-0.45, 0.45) * unit, by + rand(0.15, 0.4) * unit, 5))
  }
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const light = 1 - clamp01(age / 0.85)
      ctx.save()
      ctx.globalAlpha = 0.5 * light
      ctx.fillStyle = FX.bolt
      ctx.fillRect(0, 0, width, height)
      ctx.lineJoin = 'round'
      ctx.lineCap = 'round'
      for (const [color, weight, alpha] of [
        [FX.violet, 0.034, 0.35],
        [FX.sky, 0.016, 0.7],
        [FX.white, 0.006, 1],
      ] as const) {
        ctx.strokeStyle = color
        ctx.globalAlpha = alpha * clamp01((LIGHTNING_SECONDS - age) / 0.8)
        bolts.forEach((bolt, i) => {
          ctx.lineWidth = unit * weight * (i ? 0.45 : 1)
          ctx.beginPath()
          for (const [px, py] of bolt) ctx.lineTo(px, py)
          ctx.stroke()
        })
      }
      ctx.restore()
      return age < LIGHTNING_SECONDS
    },
  }
}
