import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { createDrift } from './burst-drift'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, slam } from './burst-kit'
import { createShower } from './burst-shower'

const RAIN_SECONDS = 4.3
const JUGGLE_SECONDS = 3.2
const BALLS = 5
/** Balls going round in arcs over her hands. */
export function createJuggle({ unit }: BurstOrigin): Burst {
  const [reach, high, size] = [unit * 0.32, unit * 0.52, unit * 0.045]
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      ctx.save()
      ctx.globalAlpha = clamp01(age * 5) * clamp01((JUGGLE_SECONDS - age) * 3)
      for (let i = 0; i < BALLS; i++) {
        const turn = age * 0.85 + (i * 2) / BALLS
        const side = Math.floor(turn) % 2 ? -1 : 1
        const t = turn % 1
        const [x, y] = [width / 2 + side * reach * (2 * t - 1), height * 0.76 - 4 * high * t * (1 - t)]
        ctx.fillStyle = PARTY_COLORS[i % PARTY_COLORS.length]
        disc(ctx, x, y, size)
        ctx.fillStyle = withAlpha(FX.white, 0.6)
        disc(ctx, x - size * 0.32, y - size * 0.36, size * 0.24)
      }
      ctx.restore()
      return age < JUGGLE_SECONDS
    },
  }
}

function flute(g: CanvasRenderingContext2D, s: number): void {
  g.fillStyle = FX.gold
  g.beginPath()
  g.moveTo(-s * 0.15, -s * 0.3)
  g.lineTo(s * 0.15, -s * 0.3)
  g.quadraticCurveTo(s * 0.13, s * 0.12, 0, s * 0.14)
  g.quadraticCurveTo(-s * 0.13, s * 0.12, -s * 0.15, -s * 0.3)
  g.fill()
  g.strokeStyle = FX.waterLight
  g.lineCap = 'round'
  g.lineWidth = s * 0.025
  g.beginPath()
  g.moveTo(-s * 0.17, -s * 0.48)
  g.quadraticCurveTo(-s * 0.17, s * 0.14, 0, s * 0.16)
  g.quadraticCurveTo(s * 0.17, s * 0.14, s * 0.17, -s * 0.48)
  g.moveTo(0, s * 0.16)
  g.lineTo(0, s * 0.48)
  g.moveTo(-s * 0.14, s * 0.48)
  g.lineTo(s * 0.14, s * 0.48)
  g.stroke()
}

const TOAST_SECONDS = 2.4
const CLINK_AT = 0.24
/** Two glasses meet in front of her and part. */
export function createToast(origin: BurstOrigin): Burst {
  const size = origin.unit * 0.36
  let sparkle: Burst | null = null
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const [x, y] = [width / 2, height * 0.74]
      const near = slam(age / CLINK_AT) - 0.12 * easeOut((age - CLINK_AT) / 0.5)
      ctx.save()
      ctx.globalAlpha = clamp01(age * 8) * clamp01((TOAST_SECONDS - age) * 3)
      for (const side of [-1, 1]) {
        ctx.save()
        ctx.translate(x + side * size * (0.22 + (1 - near) * 1.4), y)
        ctx.rotate(-side * 0.24 * near)
        flute(ctx, size)
        ctx.restore()
      }
      ctx.restore()
      if (age >= CLINK_AT) sparkle ??= createShower('sparkle', { ...origin, x, y: y - size * 0.45 })
      sparkle?.step(ctx, dt, width, height)
      return age < TOAST_SECONDS
    },
  }
}

const PANELS = [-1, -0.5, 0, 0.5, 1] as const
/** Open umbrella of half-width `s`, its rim at y = 0 and the pole hanging from it. */
function umbrella(g: CanvasRenderingContext2D, s: number): void {
  g.strokeStyle = FX.wood
  g.lineCap = 'round'
  g.lineWidth = s * 0.045
  g.beginPath()
  g.moveTo(0, -s * 0.72)
  g.lineTo(0, s * 0.95)
  g.arc(-s * 0.1, s * 0.95, s * 0.1, 0, Math.PI * 0.9)
  g.stroke()
  for (let i = 0; i < PANELS.length - 1; i++) {
    const [left, right] = [PANELS[i] * s, PANELS[i + 1] * s]
    g.fillStyle = i % 2 ? FX.pink : FX.rose
    g.beginPath()
    g.moveTo(0, -s * 0.66)
    g.quadraticCurveTo(left * 0.95, -s * 0.6, left, 0)
    g.quadraticCurveTo((left + right) / 2, -s * 0.14, right, 0)
    g.quadraticCurveTo(right * 0.95, -s * 0.6, 0, -s * 0.66)
    g.fill()
  }
}

/** Rain over the window and an umbrella above her: nothing falls under it. */
export function createRain(origin: BurstOrigin): Burst {
  const rain = createDrift('drops', origin)
  const half = origin.unit * 0.38
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const open = slam(age / 0.35)
      const [x, y] = [width / 2, height * 0.05 + half * 0.66]
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, width, height)
      ctx.rect(x - half * open, y - half * 0.4, half * 2 * open, height)
      ctx.clip('evenodd')
      const raining = rain.step(ctx, dt, width, height)
      ctx.restore()
      ctx.save()
      ctx.globalAlpha = clamp01((RAIN_SECONDS - age) * 3)
      ctx.translate(x, y)
      ctx.scale(open, 1)
      umbrella(ctx, half)
      ctx.restore()
      return raining || age < RAIN_SECONDS
    },
  }
}

const FIZZ_SECONDS = 3.4
/** A sparkler burning by her side: short bright needles, never a flash. */
export function createFizz({ unit, density }: BurstOrigin): Burst {
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const [x, y] = [width * 0.7 + Math.sin(age * 3) * unit * 0.05, height * 0.42 + Math.cos(age * 2) * unit * 0.03]
      ctx.save()
      ctx.globalAlpha = clamp01(age * 5) * clamp01((FIZZ_SECONDS - age) * 3)
      ctx.lineCap = 'round'
      ctx.strokeStyle = FX.steelDeep
      ctx.lineWidth = unit * 0.009
      ctx.beginPath()
      ctx.moveTo(x, y)
      ctx.lineTo(x + unit * 0.03, y + unit * 0.34)
      ctx.stroke()
      const glow = ctx.createRadialGradient(x, y, 0, x, y, unit * 0.2)
      glow.addColorStop(0, withAlpha(FX.flameCore, 0.8))
      glow.addColorStop(1, withAlpha(FX.orange, 0))
      ctx.fillStyle = glow
      disc(ctx, x, y, unit * 0.2)
      for (let i = 0; i < Math.round(14 + 34 * density); i++) {
        const [angle, near, far] = [rand(0, Math.PI * 2), rand(0.01, 0.12), rand(0.02, 0.09)]
        ctx.strokeStyle = i % 3 ? FX.lemon : FX.white
        ctx.lineWidth = unit * rand(0.002, 0.006)
        ctx.beginPath()
        ctx.moveTo(x + Math.cos(angle) * near * unit, y + Math.sin(angle) * near * unit)
        ctx.lineTo(x + Math.cos(angle) * (near + far) * unit, y + Math.sin(angle) * (near + far) * unit)
        ctx.stroke()
      }
      ctx.restore()
      return age < FIZZ_SECONDS
    },
  }
}
