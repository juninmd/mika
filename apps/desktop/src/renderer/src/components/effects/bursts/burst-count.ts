import { FX, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, slam } from './burst-kit'

const FACE = '"Inter Variable", Inter, system-ui, sans-serif'
/** Where the numerals stand, as a share of the window: over her head, with the ring around her. */
const NUMBER_Y = 0.17
const RING_Y = 0.46
const TICKS = 60

interface Lettering {
  text: string
  size: number
  fill: string | CanvasGradient
  glow: string
}

/** Ink around, light behind: readable over any wallpaper when the window has no background. */
function letters(ctx: CanvasRenderingContext2D, { text, size, fill, glow }: Lettering): void {
  ctx.font = `900 ${size}px ${FACE}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.shadowColor = glow
  ctx.shadowBlur = size * 0.28
  ctx.lineWidth = size * 0.1
  ctx.strokeStyle = FX.ink
  ctx.strokeText(text, 0, 0)
  ctx.shadowBlur = 0
  ctx.fillStyle = fill
  ctx.fillText(text, 0, 0)
}

const HEAT = [FX.rose, FX.orange, FX.violet, FX.sky] as const

/** Sixty marks around her: one lap of light for each second. */
function lap(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  unit: number,
  t: number,
  color: string,
  alpha: number,
) {
  const radius = unit * (0.44 + 0.03 * easeOut(t))
  ctx.lineCap = 'round'
  for (let i = 0; i < TICKS; i++) {
    const angle = (i / TICKS) * Math.PI * 2 - Math.PI / 2
    const lit = i / TICKS <= t
    const long = unit * (i % 5 ? 0.018 : 0.034)
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    ctx.strokeStyle = withAlpha(lit ? color : FX.white, alpha * (lit ? 0.95 : 0.22))
    ctx.lineWidth = unit * (i % 5 ? 0.005 : 0.009)
    ctx.beginPath()
    ctx.moveTo(x + cos * radius, y + sin * radius)
    ctx.lineTo(x + cos * (radius + long), y + sin * (radius + long))
    ctx.stroke()
  }
}

/** One second of the final count: the number slams in over her head and a shockwave leaves the ring. */
export function createCount({ unit, text = '' }: BurstOrigin): Burst {
  const left = Number(text)
  const color = HEAT[Math.min(HEAT.length - 1, Math.floor((left - 1) / 3))] ?? FX.sky
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const t = clamp01(age)
      const fade = clamp01((1.08 - age) / 0.2)
      const [x, y] = [width / 2, height * RING_Y]
      lap(ctx, x, y, unit, t, color, fade)
      ctx.strokeStyle = withAlpha(color, 0.6 * (1 - easeOut(t)))
      ctx.lineWidth = unit * 0.03 * (1 - t)
      ctx.beginPath()
      ctx.arc(x, y, unit * (0.44 + 0.5 * easeOut(t)), 0, Math.PI * 2)
      ctx.stroke()
      ctx.save()
      ctx.globalAlpha = fade
      ctx.translate(x, Math.max(height * NUMBER_Y, unit * 0.19))
      const scale = Math.max(0, slam(age / 0.26)) * (1 + 0.05 * t)
      ctx.scale(scale, scale)
      letters(ctx, { text, size: unit * 0.36, fill: FX.white, glow: color })
      ctx.restore()
      return age < 1.08
    },
  }
}

const golden = (ctx: CanvasRenderingContext2D, size: number): CanvasGradient => {
  const metal = ctx.createLinearGradient(0, -size * 0.42, 0, size * 0.42)
  metal.addColorStop(0, FX.flameCore)
  metal.addColorStop(0.45, FX.gold)
  metal.addColorStop(0.56, FX.goldDeep)
  metal.addColorStop(1, FX.lemon)
  return metal
}

const YEAR_SECONDS = 12
/** The new year in gold over her head, each figure dropping into place. */
export function createYear({ unit, density, text = '' }: BurstOrigin): Burst {
  const figures = [...text]
  const size = unit * 0.3
  const sparks = Array.from({ length: Math.round(46 * density) }, () => ({
    x: rand(-0.44, 0.44) * unit,
    y: rand(-0.16, 0.16) * unit,
    size: unit * rand(0.004, 0.011),
    phase: rand(0, Math.PI * 2),
  }))
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      ctx.save()
      ctx.globalAlpha = clamp01((YEAR_SECONDS - age) * 1.2)
      ctx.translate(width / 2, height * NUMBER_Y)
      const fill = golden(ctx, size)
      figures.forEach((text, i) => {
        const t = (age - i * 0.09) / 0.42
        if (t <= 0) return
        ctx.save()
        ctx.translate((i - (figures.length - 1) / 2) * size * 0.68, Math.sin(age * 2.2 + i * 0.7) * unit * 0.008)
        const scale = Math.max(0, slam(t))
        ctx.scale(scale, scale)
        letters(ctx, { text, size, fill, glow: FX.orange })
        ctx.restore()
      })
      for (const spark of sparks) {
        ctx.fillStyle = withAlpha(FX.white, Math.max(0, Math.sin(age * 5 + spark.phase)) ** 6)
        disc(ctx, spark.x, spark.y, spark.size)
      }
      ctx.restore()
      return age < YEAR_SECONDS
    },
  }
}

const HEADLINE_SECONDS = 7
/** The greeting on a ribbon across the foot of the window, never over her face. */
export function createHeadline({ unit, text = '' }: BurstOrigin): Burst {
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const open = easeOut((age - 0.25) / 0.5) * clamp01((HEADLINE_SECONDS - age) * 2.5)
      if (open <= 0) return age < HEADLINE_SECONDS
      ctx.save()
      ctx.translate(width / 2, height * 0.8)
      ctx.font = `900 100px ${FACE}`
      // As large as the window lets the words be, in any language.
      const size = Math.min(unit * 0.115, (width * 0.84 * 100) / Math.max(1, ctx.measureText(text).width))
      ctx.globalAlpha = clamp01(open * 1.4)
      ctx.scale(0.7 + 0.3 * open, 1)
      const [half, tall] = [width * 0.56, size * 0.95]
      ctx.fillStyle = withAlpha(FX.ink, 0.72)
      ctx.fillRect(-half, -tall, half * 2, tall * 2)
      ctx.fillStyle = FX.gold
      for (const side of [-1, 1]) ctx.fillRect(-half * open, side * tall - size * 0.03, half * 2 * open, size * 0.06)
      letters(ctx, { text, size, fill: golden(ctx, size), glow: FX.rose })
      ctx.restore()
      return age < HEADLINE_SECONDS
    },
  }
}
