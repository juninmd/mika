import { FX, PARTY_COLORS, withAlpha } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, pick } from './burst-kit'

type Draw = (g: CanvasRenderingContext2D, size: number, color: string) => void

const bubble: Draw = (g, s) => {
  const film = g.createRadialGradient(0, 0, s * 0.3, 0, 0, s * 0.5)
  film.addColorStop(0, withAlpha(FX.waterLight, 0.04))
  film.addColorStop(0.75, withAlpha(FX.pink, 0.2))
  film.addColorStop(1, withAlpha(FX.sky, 0.65))
  g.fillStyle = film
  disc(g, 0, 0, s * 0.5)
  g.fillStyle = withAlpha(FX.white, 0.85)
  g.beginPath()
  g.ellipse(-s * 0.2, -s * 0.24, s * 0.1, s * 0.05, -0.7, 0, Math.PI * 2)
  g.fill()
}

const balloon: Draw = (g, s, color) => {
  g.strokeStyle = withAlpha(FX.white, 0.7)
  g.lineWidth = Math.max(1, s * 0.012)
  g.beginPath()
  g.moveTo(0, s * 0.6)
  g.bezierCurveTo(s * 0.14, s * 0.9, -s * 0.14, s * 1.15, 0, s * 1.5)
  g.stroke()
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, s * 0.56)
  g.bezierCurveTo(-s * 0.62, s * 0.15, -s * 0.5, -s * 0.6, 0, -s * 0.6)
  g.bezierCurveTo(s * 0.5, -s * 0.6, s * 0.62, s * 0.15, 0, s * 0.56)
  g.lineTo(s * 0.06, s * 0.64)
  g.lineTo(-s * 0.06, s * 0.64)
  g.fill()
  g.fillStyle = withAlpha(FX.white, 0.5)
  g.beginPath()
  g.ellipse(-s * 0.2, -s * 0.3, s * 0.07, s * 0.15, 0.5, 0, Math.PI * 2)
  g.fill()
}

const drop: Draw = (g, s) => {
  g.strokeStyle = withAlpha(FX.sky, 0.75)
  g.lineCap = 'round'
  g.lineWidth = Math.max(1, s * 0.05)
  g.beginPath()
  g.moveTo(0, -s * 0.5)
  g.lineTo(0, s * 0.5)
  g.stroke()
}

const note: Draw = (g, s, color) => {
  g.fillStyle = g.strokeStyle = color
  g.lineWidth = s * 0.09
  g.beginPath()
  g.ellipse(-s * 0.14, s * 0.34, s * 0.19, s * 0.14, -0.4, 0, Math.PI * 2)
  g.fill()
  g.beginPath()
  g.moveTo(s * 0.02, s * 0.3)
  g.lineTo(s * 0.02, -s * 0.45)
  g.quadraticCurveTo(s * 0.12, -s * 0.22, s * 0.34, -s * 0.12)
  g.stroke()
}

/** Six arms with a pair of barbs each; the small ones are just a dot. */
const flake: Draw = (g, s, color) => {
  g.fillStyle = g.strokeStyle = color
  if (s < 9) return disc(g, 0, 0, s * 0.3)
  g.lineCap = 'round'
  g.lineWidth = Math.max(1, s * 0.055)
  g.beginPath()
  for (let i = 0; i < 6; i++) {
    const [cos, sin] = [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3)]
    const at = (along: number, aside: number) => [cos * along - sin * aside, sin * along + cos * aside] as const
    g.moveTo(0, 0)
    g.lineTo(...at(s * 0.5, 0))
    for (const side of [-1, 1]) {
      g.moveTo(...at(s * 0.27, 0))
      g.lineTo(...at(s * 0.41, side * s * 0.13))
    }
  }
  g.stroke()
}

const chevron: Draw = (g, s, color) => {
  g.strokeStyle = color
  g.lineJoin = g.lineCap = 'round'
  g.lineWidth = s * 0.2
  for (const y of [0, s * 0.38]) {
    g.beginPath()
    g.moveTo(-s * 0.4, y + s * 0.1)
    g.lineTo(0, y - s * 0.28)
    g.lineTo(s * 0.4, y + s * 0.1)
    g.stroke()
  }
}

interface DriftLook {
  draw: Draw
  colors: readonly string[]
  count: number
  /** Share of the window's shorter side. */
  size: readonly [number, number]
  /** Window heights per second: negative rises, positive falls. */
  speed: readonly [number, number]
  /** Height each one starts at (0 top, 1 bottom), as a share of the window. */
  from: readonly [number, number]
  /** Share of the window crossed in its life, sideways swing and tilt. */
  sway: number
  /** The last one starts this many seconds after the first. */
  spread: number
  life: readonly [number, number]
}

const LOOKS = {
  bubbles: {
    draw: bubble,
    colors: [FX.sky],
    count: 34,
    size: [0.03, 0.13],
    speed: [-0.34, -0.16],
    from: [0.55, 1.05],
    sway: 0.05,
    spread: 1.4,
    life: [1.6, 3],
  },
  balloons: {
    draw: balloon,
    colors: PARTY_COLORS,
    count: 13,
    size: [0.13, 0.2],
    speed: [-0.52, -0.36],
    from: [1.15, 1.35],
    sway: 0.035,
    spread: 1,
    life: [3.6, 4.4],
  },
  drops: {
    draw: drop,
    colors: [FX.sky],
    count: 340,
    size: [0.04, 0.09],
    speed: [1.3, 1.9],
    from: [-0.2, -0.05],
    sway: 0,
    spread: 3.4,
    life: [1, 1],
  },
  snowfall: {
    draw: flake,
    colors: [FX.white, FX.snow, FX.waterLight],
    count: 90,
    size: [0.012, 0.055],
    speed: [0.12, 0.26],
    from: [-0.25, 0.35],
    sway: 0.03,
    spread: 3.2,
    life: [3.6, 5.4],
  },
  notes: {
    draw: note,
    colors: PARTY_COLORS,
    count: 20,
    size: [0.06, 0.12],
    speed: [-0.24, -0.13],
    from: [0.35, 0.8],
    sway: 0.05,
    spread: 2,
    life: [1.4, 2.2],
  },
  'level-up': {
    draw: chevron,
    colors: [FX.gold, FX.lemon, FX.mint],
    count: 26,
    size: [0.04, 0.09],
    speed: [-0.75, -0.4],
    from: [0.6, 1.05],
    sway: 0,
    spread: 0.7,
    life: [0.8, 1.4],
  },
} satisfies Record<string, DriftLook>

export type DriftId = keyof typeof LOOKS

/** Things that belong to the scene instead of hitting the glass: they cross the window on their own way. */
export function createDrift(id: DriftId, { unit, density }: BurstOrigin): Burst {
  const look: DriftLook = LOOKS[id]
  const count = Math.max(4, Math.round(look.count * density))
  const items = Array.from({ length: count }, (_, i) => ({
    x: (i + rand(0.1, 0.9)) / count,
    y: rand(...look.from),
    speed: rand(...look.speed),
    size: unit * rand(...look.size),
    color: pick(look.colors),
    waits: rand(0, look.spread),
    life: rand(...look.life),
    phase: rand(0, Math.PI * 2),
  }))
  let age = 0
  return {
    step(ctx, dt, width, height) {
      age += dt
      for (const item of items) {
        const [lived, swing] = [age - item.waits, Math.sin(item.phase + age * 2)]
        if (lived <= 0 || lived >= item.life) continue
        ctx.save()
        ctx.globalAlpha = clamp01(lived * 6) * clamp01((item.life - lived) * 4)
        ctx.translate((item.x + swing * look.sway) * width, (item.y + item.speed * lived) * height)
        ctx.rotate(swing * look.sway * 3)
        look.draw(ctx, item.size, item.color)
        ctx.restore()
      }
      return items.some((item) => age < item.waits + item.life)
    },
  }
}
