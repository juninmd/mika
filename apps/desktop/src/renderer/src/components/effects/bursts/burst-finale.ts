import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, easeOut } from './burst-kit'

type Kind = 'peony' | 'willow' | 'ring' | 'heart' | 'crackle'
const KINDS: readonly Kind[] = ['peony', 'ring', 'willow', 'peony', 'heart', 'crackle']
const CLIMB = 0.6
/** How long each kind hangs in the sky (s). */
const LIVES: Record<Kind, number> = { peony: 1.9, ring: 1.6, willow: 3.4, heart: 2.2, crackle: 2 }
/** Seconds the finale lasts, and the shells it takes at full quality. */
export const FINALE_SECONDS = 16
const SHELLS = 34

interface Spark {
  /** Where it ends up, in reaches from the centre. */
  x: number
  y: number
  size: number
  phase: number
}
interface Shell {
  kind: Kind
  starts: number
  x: number
  y: number
  reach: number
  color: string
  core: string
  sparks: Spark[]
}

const heartAt = (angle: number): [number, number] => [
  Math.sin(angle) ** 3,
  -(13 * Math.cos(angle) - 5 * Math.cos(2 * angle) - 2 * Math.cos(3 * angle) - Math.cos(4 * angle)) / 16,
]

function sparkOf(kind: Kind, i: number, count: number, unit: number): Spark {
  const angle = (i / count) * Math.PI * 2 + rand(-0.05, 0.05)
  const far = kind === 'ring' ? (i % 4 ? 1 : 0.42) : Math.sqrt(rand(0.12, 1))
  const [x, y] = kind === 'heart' ? heartAt(angle) : [Math.cos(angle) * far, Math.sin(angle) * far]
  return { x, y, size: unit * rand(0.0024, 0.005), phase: rand(0, Math.PI * 2) }
}

/** Slow at first, then a wall of light: the last third of the shells go up in the last quarter. */
const launchAt = (share: number): number => (FINALE_SECONDS - CLIMB - 3.4) * share ** 0.72

function shell(i: number, total: number, { unit, density }: BurstOrigin): Shell {
  const kind = KINDS[i % KINDS.length]
  const count = Math.max(16, Math.round((kind === 'willow' ? 46 : 64) * density))
  const lane = [0.16, 0.84, 0.38, 0.7, 0.08, 0.92, 0.55][i % 7]
  return {
    kind,
    starts: i < 3 ? i * 0.12 : launchAt(i / total) + rand(0, 0.2),
    x: lane + rand(-0.05, 0.05),
    y: rand(0.1, 0.44),
    reach: unit * rand(0.24, 0.42),
    color: kind === 'willow' ? FX.gold : PARTY_COLORS[(i * 5 + 1) % PARTY_COLORS.length],
    core: [FX.white, FX.lemon, FX.flameCore][i % 3],
    sparks: Array.from({ length: count }, (_, k) => sparkOf(kind, k, count, unit)),
  }
}

function rise(ctx: CanvasRenderingContext2D, x: number, y: number, floor: number, t: number, unit: number): void {
  const [head, wobble] = [floor + (y - floor) * easeOut(t), Math.sin(t * 22) * unit * 0.004]
  const tail = ctx.createLinearGradient(0, head, 0, head + unit * 0.2)
  tail.addColorStop(0, withAlpha(FX.flameCore, 0.95))
  tail.addColorStop(1, withAlpha(FX.orange, 0))
  ctx.fillStyle = tail
  ctx.fillRect(x + wobble - unit * 0.0025, head, unit * 0.005, unit * 0.2)
}

function flash(ctx: CanvasRenderingContext2D, x: number, y: number, reach: number, color: string, t: number): void {
  const light = ctx.createRadialGradient(x, y, 0, x, y, reach * 1.25)
  light.addColorStop(0, withAlpha(color, 0.42 * (1 - t) ** 2))
  light.addColorStop(1, withAlpha(color, 0))
  ctx.fillStyle = light
  disc(ctx, x, y, reach * 1.25)
}

function open(ctx: CanvasRenderingContext2D, one: Shell, x: number, y: number, t: number, age: number): void {
  const { kind, reach, color, core, sparks } = one
  const heavy = kind === 'willow' ? 1.15 : 0.36
  const at = (share: number) => ({ spread: reach * easeOut(share * 1.5), sink: reach * heavy * share * share })
  const [head, tail] = [at(t), at(Math.max(0, t - (kind === 'willow' ? 0.2 : 0.1)))]
  const fade = clamp01((1 - t) * 1.7)
  flash(ctx, x, y, reach, color, t)
  ctx.lineCap = 'round'
  ctx.strokeStyle = withAlpha(color, 0.72 * fade)
  for (const { x: dx, y: dy, size } of sparks) {
    ctx.lineWidth = size * 1.25
    ctx.beginPath()
    ctx.moveTo(x + dx * tail.spread, y + dy * tail.spread + tail.sink)
    ctx.lineTo(x + dx * head.spread, y + dy * head.spread + head.sink)
    ctx.stroke()
  }
  for (const { x: dx, y: dy, size, phase } of sparks) {
    // Crackling stars go out and come back on their own; the others just fade.
    const twinkle = kind === 'crackle' ? Math.max(0, Math.sin(age * 26 + phase)) : 1
    ctx.fillStyle = withAlpha(core, fade * twinkle)
    disc(ctx, x + dx * head.spread, y + dy * head.spread + head.sink, size * (kind === 'crackle' ? 1.7 : 1.05))
  }
}

/** The big one: sixteen seconds of peonies, rings, golden willows and hearts, building up to the end. */
export function createFinale(origin: BurstOrigin): Burst {
  const total = Math.max(9, Math.round(SHELLS * origin.density))
  const shells = Array.from({ length: total }, (_, i) => shell(i, total, origin))
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      let more = false
      for (const one of shells) {
        const [lived, life] = [age - one.starts, LIVES[one.kind]]
        if (lived < CLIMB + life) more = true
        if (lived <= 0 || lived >= CLIMB + life) continue
        const [x, y] = [one.x * width, one.y * height]
        if (lived < CLIMB) rise(ctx, x, y, height, lived / CLIMB, origin.unit)
        else open(ctx, one, x, y, (lived - CLIMB) / life, age)
      }
      return more
    },
  }
}
