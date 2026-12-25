import { FX, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, easeOut } from './burst-kit'

const FLASH_SECONDS = 0.9
const FRAME_SECONDS = 1.5
/** The camera fires at the viewer: one white swell that dies slowly, never a strobe, and the viewfinder's corners. */
export function createFlash({ unit }: BurstOrigin): Burst {
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const light = clamp01(age / 0.05) * (1 - easeOut(age / FLASH_SECONDS))
      ctx.fillStyle = withAlpha(FX.white, 0.72 * light)
      ctx.fillRect(0, 0, width, height)
      const [arm, edge] = [unit * 0.09, unit * (0.1 - 0.03 * easeOut(age / 0.25))]
      ctx.strokeStyle = withAlpha(FX.white, 0.9 * clamp01((FRAME_SECONDS - age) * 2.5))
      ctx.lineWidth = Math.max(2, unit * 0.007)
      ctx.lineCap = 'round'
      for (const [x, y, sx, sy] of [
        [edge, edge, 1, 1],
        [width - edge, edge, -1, 1],
        [edge, height - edge, 1, -1],
        [width - edge, height - edge, -1, -1],
      ] as const) {
        ctx.beginPath()
        ctx.moveTo(x + sx * arm, y)
        ctx.lineTo(x, y)
        ctx.lineTo(x, y + sy * arm)
        ctx.stroke()
      }
      return age < FRAME_SECONDS
    },
  }
}

const SLASH_SECONDS = 1.7
/** Seconds the blade takes to cross the window. */
const CUT = 0.13
/** A blade of light through the whole window: the cut opens from one end to the other and closes. */
export function createSlash({ x, y, unit, density }: BurstOrigin): Burst {
  const tilt = 0.62 + rand(-0.08, 0.08)
  const sparks = Array.from({ length: Math.round(20 + 50 * density) }, () => ({
    along: rand(-1, 1),
    drift: rand(-0.5, 0.5),
    fall: rand(0.1, 0.7),
    size: unit * rand(0.003, 0.009),
    life: rand(0.5, 1.4),
  }))
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      const half = Math.hypot(width, height) * 0.62
      const cut = clamp01(age / CUT)
      const open = (1 - easeOut((age - CUT) / 0.9)) * unit * 0.034
      ctx.save()
      ctx.translate(x, y)
      ctx.rotate(tilt)
      ctx.globalAlpha = clamp01((SLASH_SECONDS - age) * 2)
      const tip = -half + 2 * half * cut
      for (const [width, color] of [
        [3.4, withAlpha(FX.rose, 0.28)],
        [1.9, withAlpha(FX.pink, 0.65)],
        [1, FX.white],
      ] as const) {
        ctx.fillStyle = color
        ctx.beginPath()
        ctx.moveTo(-half, 0)
        ctx.quadraticCurveTo((tip - half) / 2, -open * width, tip, 0)
        ctx.quadraticCurveTo((tip - half) / 2, open * width, -half, 0)
        ctx.fill()
      }
      for (const { along, drift, fall, size, life } of sparks) {
        const t = (age - ((along + 1) / 2) * CUT) / life
        if (t <= 0 || t >= 1) continue
        ctx.fillStyle = withAlpha(t < 0.4 ? FX.white : FX.pink, 1 - t)
        const [sx, sy] = [
          along * half * 0.8 + drift * unit * 0.3 * t,
          (drift > 0 ? 1 : -1) * fall * unit * 0.4 * easeOut(t),
        ]
        ctx.fillRect(sx - size * 2, sy - size / 2, size * 4, size)
      }
      ctx.restore()
      return age < SLASH_SECONDS
    },
  }
}
