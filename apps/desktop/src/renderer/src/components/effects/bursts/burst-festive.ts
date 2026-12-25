import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut, slam } from './burst-kit'

const STREAMER_SECONDS = 3.2
const LINKS = 46
/** Paper serpentines: thrown out in a fan, they uncoil, hang for a moment and slide down the glass. */
export function createStreamers({ x, y, unit, density }: BurstOrigin): Burst {
  const count = Math.max(4, Math.round(11 * density))
  const rolls = Array.from({ length: count }, (_, i) => ({
    angle: -Math.PI / 2 + ((i + 0.5) / count - 0.5) * 3.7 + rand(-0.12, 0.12),
    long: unit * rand(0.5, 0.95),
    coil: unit * rand(0.016, 0.03),
    turns: rand(6, 10),
    phase: rand(0, Math.PI * 2),
    color: PARTY_COLORS[i % PARTY_COLORS.length],
    waits: rand(0, 0.18),
  }))
  let age = 0
  return {
    step(ctx, dt) {
      age += dt
      ctx.save()
      ctx.globalAlpha = clamp01((STREAMER_SECONDS - age) * 1.6)
      ctx.lineCap = ctx.lineJoin = 'round'
      ctx.lineWidth = unit * 0.011
      for (const { angle, long, coil, turns, phase, color, waits } of rolls) {
        const out = easeOut((age - waits) / 0.75)
        if (out <= 0) continue
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
        ctx.strokeStyle = color
        ctx.beginPath()
        for (let i = 0; i <= LINKS; i++) {
          const t = i / LINKS
          const wave = t * turns * Math.PI * 2 + phase + age * 2.4
          const [along, aside] = [long * t * out + Math.cos(wave) * coil * 0.8, Math.sin(wave) * coil]
          const sag = unit * 0.34 * t * t * out + unit * 0.16 * Math.max(0, age - 1) ** 2
          ctx.lineTo(x + cos * along - sin * aside, y + sin * along + cos * aside + sag)
        }
        ctx.stroke()
      }
      ctx.restore()
      return age < STREAMER_SECONDS
    },
  }
}

const GHOST_SECONDS = 2.3
function sheet(g: CanvasRenderingContext2D, s: number, age: number): void {
  g.beginPath()
  g.moveTo(-s, s * 0.95)
  g.bezierCurveTo(-s * 1.02, -s * 0.5, -s * 0.72, -s * 1.12, 0, -s * 1.12)
  g.bezierCurveTo(s * 0.72, -s * 1.12, s * 1.02, -s * 0.5, s, s * 0.95)
  const waves = 5
  for (let i = 0; i < waves; i++) {
    const [from, to] = [1 - (i / waves) * 2, 1 - ((i + 1) / waves) * 2]
    const hem = s * (0.95 + 0.05 * Math.sin(age * 6 + i))
    g.quadraticCurveTo(((from + to) / 2) * s, hem + s * (i % 2 ? 0.22 : -0.2), to * s, s * 0.95)
  }
  g.closePath()
}

function face(g: CanvasRenderingContext2D, s: number, shout: number): void {
  const oval = (x: number, y: number, rx: number, ry: number, color: string) => {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x * s, y * s, rx * s, ry * s, 0, 0, Math.PI * 2)
    g.fill()
  }
  for (const side of [-1, 1]) {
    oval(side * 0.34, -0.36, 0.13, 0.2, FX.ink)
    oval(side * 0.34 + 0.04, -0.44, 0.045, 0.06, FX.white)
    oval(side * 0.62, -0.08, 0.12, 0.07, withAlpha(FX.pink, 0.75))
  }
  oval(0, 0.1, 0.17 + 0.08 * shout, 0.1 + 0.2 * shout, FX.roseDeep)
  oval(0, 0.1 + 0.16 * shout, 0.11, 0.09 * shout, FX.pink)
}

/** The ghost squashes against the glass, shouts, and melts upwards. */
export function createGhost({ x, y, unit }: BurstOrigin): Burst {
  let age = 0
  return {
    step(ctx, dt) {
      age += dt
      const leaving = clamp01((age - 1.45) / (GHOST_SECONDS - 1.45))
      const size = unit * 0.3 * slam(age / 0.26) * (1 + leaving * 0.25)
      ctx.save()
      ctx.globalAlpha = 1 - leaving
      ctx.translate(x + Math.sin(age * 5) * unit * 0.012, y - leaving * unit * 0.3)
      ctx.rotate(Math.sin(age * 4) * 0.06)
      const squash = 1 + 0.16 * Math.exp(-age * 5) * Math.cos(age * 24)
      ctx.scale(squash, 2 - squash)
      sheet(ctx, size, age)
      ctx.fillStyle = withAlpha(FX.snow, 0.95)
      ctx.fill()
      ctx.strokeStyle = FX.snowShade
      ctx.lineWidth = size * 0.035
      ctx.stroke()
      face(ctx, size, clamp01(age * 6) * (1 - leaving))
      ctx.restore()
      return age < GHOST_SECONDS
    },
  }
}

const DIE_SECONDS = 3.2
const ROLLS = 0.95
const FACES = 20

/** Outline of a d20 seen from the front, and the triangle its number sits in. */
function die(g: CanvasRenderingContext2D, s: number, glow: string): void {
  const corner = (i: number, r: number) => {
    const angle = -Math.PI / 2 + (i * Math.PI) / 3
    return [Math.cos(angle) * r, Math.sin(angle) * r] as const
  }
  const inner = [0, 2, 4].map((i) => corner(i, s * 0.6))
  const facet = (color: string, points: readonly (readonly [number, number])[]) => {
    g.fillStyle = color
    g.beginPath()
    for (const [px, py] of points) g.lineTo(px, py)
    g.closePath()
    g.fill()
    g.stroke()
  }
  g.strokeStyle = glow
  g.lineWidth = s * 0.028
  g.lineJoin = 'round'
  for (let i = 0; i < 6; i++) {
    const near = inner[Math.floor(((i + 1) % 6) / 2)]
    facet(i % 2 ? FX.violetDeep : FX.violet, [corner(i, s), corner((i + 1) % 6, s), near])
  }
  for (let k = 0; k < 3; k++) facet(FX.violetDeep, [corner(k * 2 + 1, s), inner[k], inner[(k + 1) % 3]])
  facet(FX.violet, inner)
}

/** Rolls to a stop on the glass and shows a real, unloaded roll: gold rays on a 20, red on a 1. */
export function createDieRoll({ x, y, unit }: BurstOrigin): Burst {
  const rolled = 1 + Math.floor(rand(0, FACES))
  const color = rolled === FACES ? FX.gold : rolled === 1 ? FX.rose : FX.white
  let age = 0
  return {
    step(ctx, dt) {
      age += dt
      const roll = easeOut(age / ROLLS)
      const landed = clamp01((age - ROLLS) * 5)
      const size = unit * 0.2 * (1 + 0.14 * Math.sin(landed * Math.PI))
      ctx.save()
      ctx.globalAlpha = clamp01((DIE_SECONDS - age) * 2.5)
      ctx.translate(
        x - (1 - roll) * unit * 0.45,
        y - Math.abs(Math.sin(roll * Math.PI * 2.5)) * (1 - roll) * unit * 0.3,
      )
      const halo = ctx.createRadialGradient(0, 0, size * 0.6, 0, 0, size * 2.1)
      halo.addColorStop(0, withAlpha(color, 0.5 * landed))
      halo.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = halo
      disc(ctx, 0, 0, size * 2.1)
      ctx.rotate((1 - roll) * -9)
      die(ctx, size, FX.gold)
      const shown = landed > 0 ? rolled : 1 + ((Math.floor(age * 17) * 7) % FACES)
      ctx.fillStyle = landed > 0 ? color : FX.white
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.font = `900 ${size * 0.46}px sans-serif`
      ctx.fillText(String(shown), 0, size * 0.04)
      ctx.restore()
      return age < DIE_SECONDS
    },
  }
}
