import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, pick } from './burst-kit'

const SHELLS = 6
const EVERY = 0.42
const BLOOM = 1.7
const CLIMB = 0.45

interface Shell {
  starts: number
  /** Share of the window. */
  x: number
  y: number
  reach: number
  color: string
  tip: string
  sparks: { angle: number; far: number; size: number }[]
}

function shell(i: number, unit: number, density: number): Shell {
  const count = Math.max(14, Math.round(54 * density))
  const color = PARTY_COLORS[(i + Math.floor(rand(0, 2))) % PARTY_COLORS.length]
  return {
    starts: i * EVERY + rand(0, 0.12),
    // Left, right, middle: two neighbours never open on the same spot.
    x: [0.26, 0.74, 0.5, 0.2, 0.8, 0.5][i] + rand(-0.06, 0.06),
    y: rand(0.16, 0.42),
    reach: unit * rand(0.2, 0.34),
    color,
    tip: pick([FX.white, FX.lemon, FX.flameCore]),
    sparks: Array.from({ length: count }, (_, k) => ({
      angle: (k / count) * Math.PI * 2 + rand(-0.06, 0.06),
      far: k % 3 ? rand(0.86, 1) : rand(0.45, 0.6),
      size: unit * rand(0.0026, 0.0052),
    })),
  }
}

function climb(ctx: CanvasRenderingContext2D, x: number, y: number, height: number, t: number, unit: number): void {
  const at = height + (y - height) * easeOut(t)
  const trail = ctx.createLinearGradient(0, at, 0, at + unit * 0.14)
  trail.addColorStop(0, withAlpha(FX.flameCore, 0.9))
  trail.addColorStop(1, withAlpha(FX.orange, 0))
  ctx.fillStyle = trail
  ctx.fillRect(x - unit * 0.0022, at, unit * 0.0044, unit * 0.14)
}

function bloom(ctx: CanvasRenderingContext2D, { sparks, reach, color, tip }: Shell, x: number, y: number, t: number) {
  const open = easeOut(t * 1.35)
  const fade = clamp01((1 - t) * 1.9)
  const glow = ctx.createRadialGradient(x, y, 0, x, y, reach * 1.1)
  glow.addColorStop(0, withAlpha(color, 0.34 * fade * (1 - t)))
  glow.addColorStop(1, withAlpha(color, 0))
  ctx.fillStyle = glow
  disc(ctx, x, y, reach * 1.1)
  ctx.lineCap = 'round'
  for (const { angle, far, size } of sparks) {
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    const [head, tail] = [reach * far * open, reach * far * Math.max(0, open - 0.24 * (1 - t))]
    const sink = reach * 0.42 * t * t
    ctx.strokeStyle = withAlpha(color, 0.75 * fade)
    ctx.lineWidth = size * 1.3
    ctx.beginPath()
    ctx.moveTo(x + cos * tail, y + sin * tail + sink * 0.7)
    ctx.lineTo(x + cos * head, y + sin * head + sink)
    ctx.stroke()
    ctx.fillStyle = withAlpha(tip, fade)
    disc(ctx, x + cos * head, y + sin * head + sink, size)
  }
}

/** Shells climb from the bottom edge and open over the window, one after the other. */
export function createFireworks({ unit, density }: BurstOrigin): Burst {
  const shells = Array.from({ length: density < 0.25 ? 2 : SHELLS }, (_, i) => shell(i, unit, density))
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      let more = false
      for (const one of shells) {
        const lived = age - one.starts
        if (lived < CLIMB + BLOOM) more = true
        if (lived <= 0 || lived >= CLIMB + BLOOM) continue
        const [x, y] = [one.x * width, one.y * height]
        if (lived < CLIMB) climb(ctx, x, y, height, lived / CLIMB, unit)
        else bloom(ctx, one, x, y, (lived - CLIMB) / BLOOM)
      }
      return more
    },
  }
}
