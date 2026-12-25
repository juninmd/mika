import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, disc, pick } from './burst-kit'
import { FESTIVE_LOOKS } from './shower-festive'

export type ShowerDraw = (g: CanvasRenderingContext2D, size: number, color: string, flip: number) => void

const heart: ShowerDraw = (g, s, color) => {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, s * 0.45)
  g.bezierCurveTo(-s * 0.75, -s * 0.05, -s * 0.4, -s * 0.62, 0, -s * 0.24)
  g.bezierCurveTo(s * 0.4, -s * 0.62, s * 0.75, -s * 0.05, 0, s * 0.45)
  g.fill()
}

const star: ShowerDraw = (g, s, color) => {
  g.fillStyle = color
  g.beginPath()
  for (let i = 0; i < 8; i++) {
    const [angle, radius] = [(i / 8) * Math.PI * 2, i % 2 ? s * 0.12 : s * 0.55]
    g.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
  }
  g.fill()
}

const paper: ShowerDraw = (g, s, color, flip) => {
  g.fillStyle = color
  g.fillRect(-s * 0.4, -s * 0.24 * flip, s * 0.8, s * 0.48 * flip)
}

const petal: ShowerDraw = (g, s, color, flip) => {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, s * 0.5)
  g.quadraticCurveTo(-s * 0.55 * flip, 0, -s * 0.16 * flip, -s * 0.45)
  g.lineTo(0, -s * 0.32)
  g.lineTo(s * 0.16 * flip, -s * 0.45)
  g.quadraticCurveTo(s * 0.55 * flip, 0, 0, s * 0.5)
  g.fill()
}

const coin: ShowerDraw = (g, s, _color, flip) => {
  g.fillStyle = FX.goldDeep
  g.beginPath()
  g.ellipse(s * 0.05, 0, s * 0.5 * flip, s * 0.5, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = FX.gold
  g.beginPath()
  g.ellipse(0, 0, s * 0.5 * flip, s * 0.5, 0, 0, Math.PI * 2)
  g.fill()
  g.strokeStyle = FX.flameCore
  g.lineWidth = s * 0.05
  g.beginPath()
  g.ellipse(0, 0, s * 0.36 * flip, s * 0.36, 0, 0, Math.PI * 2)
  g.stroke()
}

const SUITS = ['♥', '♠', '♦', '♣'] as const
const card: ShowerDraw = (g, s, color, flip) => {
  const width = s * 0.72 * flip
  g.fillStyle = flip > 0.35 ? FX.white : FX.violetDeep
  g.fillRect(-width / 2, -s / 2, width, s)
  g.strokeStyle = FX.creamShade
  g.lineWidth = Math.max(1, s * 0.015)
  g.strokeRect(-width / 2, -s / 2, width, s)
  if (flip <= 0.35) return
  const suit = SUITS[Math.max(0, PARTY_COLORS.indexOf(color as (typeof PARTY_COLORS)[number])) % SUITS.length]
  g.save()
  g.scale(flip, 1)
  g.fillStyle = suit === '♥' || suit === '♦' ? FX.cherry : FX.ink
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.font = `${s * 0.42}px serif`
  g.fillText(suit, 0, s * 0.02)
  g.font = `${s * 0.16}px serif`
  g.fillText(suit, -s * 0.26, -s * 0.38)
  g.fillText(suit, s * 0.26, s * 0.4)
  g.restore()
}

const kernel: ShowerDraw = (g, s, color) => {
  g.fillStyle = color
  for (let i = 0; i < 4; i++) {
    const angle = i * 1.7
    disc(g, Math.cos(angle) * s * 0.24, Math.sin(angle) * s * 0.22, s * (0.23 + (i % 2) * 0.05))
  }
  g.fillStyle = FX.gold
  disc(g, 0, s * 0.03, s * 0.11)
}

const seed: ShowerDraw = (g, s) => {
  g.fillStyle = FX.ink
  g.beginPath()
  g.ellipse(0, 0, s * 0.26, s * 0.46, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = FX.steelDeep
  g.beginPath()
  g.ellipse(-s * 0.08, -s * 0.14, s * 0.05, s * 0.14, 0.2, 0, Math.PI * 2)
  g.fill()
}

export interface ShowerLook {
  draw: ShowerDraw
  colors: readonly string[]
  count: number
  /** Share of the window's shorter side. */
  size: readonly [number, number]
  /** Outward speed and fall, in shorter sides per second. */
  speed: readonly [number, number]
  gravity: number
  drag: number
  life: readonly [number, number]
  spin: number
  tumble: number
  /** Stays the right way up: things that fly instead of falling. */
  level?: boolean
  /** Rises all along the window instead of leaving one point. */
  rising?: boolean
}

const LOOKS = {
  ...FESTIVE_LOOKS,
  confetti: {
    draw: paper,
    colors: PARTY_COLORS,
    count: 130,
    size: [0.02, 0.045],
    speed: [0.6, 2.2],
    gravity: 0.85,
    drag: 2.1,
    life: [2.2, 3.8],
    spin: 4,
    tumble: 9,
  },
  hearts: {
    draw: heart,
    colors: [FX.rose, FX.pink, FX.label],
    count: 22,
    size: [0.035, 0.11],
    speed: [0.2, 0.9],
    gravity: -0.28,
    drag: 1.6,
    life: [1.6, 2.8],
    spin: 0.6,
    tumble: 0,
  },
  sparkle: {
    draw: star,
    colors: [FX.lemon, FX.white, FX.pink, FX.sky],
    count: 70,
    size: [0.025, 0.1],
    speed: [0.3, 1.6],
    gravity: 0.1,
    drag: 2.4,
    life: [0.7, 1.7],
    spin: 2,
    tumble: 0,
  },
  petals: {
    draw: petal,
    colors: [FX.rose, FX.pink, FX.roseDeep],
    count: 46,
    size: [0.03, 0.065],
    speed: [0.2, 1.1],
    gravity: 0.3,
    drag: 1.8,
    life: [2.2, 3.8],
    spin: 1.6,
    tumble: 3,
  },
  coins: {
    draw: coin,
    colors: [FX.gold],
    count: 44,
    size: [0.045, 0.085],
    speed: [0.7, 1.8],
    gravity: 2.6,
    drag: 0.4,
    life: [1.6, 2.4],
    spin: 1.2,
    tumble: 11,
  },
  popcorn: {
    draw: kernel,
    colors: [FX.cream, FX.white, FX.flameCore],
    count: 60,
    size: [0.05, 0.11],
    speed: [0.5, 1.7],
    gravity: 1.9,
    drag: 0.7,
    life: [1.6, 2.6],
    spin: 5,
    tumble: 0,
  },
  seeds: {
    draw: seed,
    colors: [FX.ink],
    count: 16,
    size: [0.045, 0.075],
    speed: [0.25, 1],
    gravity: 1.5,
    drag: 1.4,
    life: [1.4, 2.4],
    spin: 5,
    tumble: 0,
  },
  cards: {
    draw: card,
    colors: PARTY_COLORS,
    count: 26,
    size: [0.13, 0.22],
    speed: [0.6, 1.9],
    gravity: 1.1,
    drag: 1.1,
    life: [1.8, 2.8],
    spin: 4.5,
    tumble: 6,
  },
} satisfies Record<string, ShowerLook>

export type ShowerId = keyof typeof LOOKS

/** Many small things flung from the point of impact, tumbling as they fall. */
export function createShower(id: ShowerId, { x, y, unit, density }: BurstOrigin): Burst {
  const look: ShowerLook = LOOKS[id]
  const items = Array.from({ length: Math.max(6, Math.round(look.count * density)) }, () => {
    const [angle, speed] = [rand(0, Math.PI * 2), unit * rand(...look.speed)]
    return {
      x: look.rising ? x + unit * rand(-0.9, 0.9) : x,
      y: look.rising ? y + unit * rand(0.1, 0.8) : y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - unit * look.gravity * 0.35,
      size: unit * rand(...look.size),
      color: pick(look.colors),
      turn: look.level ? rand(-0.25, 0.25) : rand(0, Math.PI * 2),
      spin: rand(-look.spin, look.spin),
      flip: rand(0, Math.PI * 2),
      life: rand(...look.life),
      sway: rand(0, Math.PI * 2),
    }
  })
  let age = 0
  return {
    step(ctx, dt) {
      age += dt
      let alive = false
      for (const item of items) {
        const t = age / item.life
        if (t >= 1) continue
        alive = true
        const keep = Math.max(0, 1 - look.drag * dt)
        item.vx *= keep
        item.vy = item.vy * keep + unit * look.gravity * dt
        item.x += (item.vx + Math.sin(item.sway + age * 3) * unit * 0.05) * dt
        item.y += item.vy * dt
        item.turn += item.spin * dt
        item.flip += look.tumble * dt
        ctx.save()
        ctx.globalAlpha = clamp01((1 - t) * 3)
        ctx.translate(item.x, item.y)
        ctx.rotate(item.turn)
        const pop = Math.min(1, age * 9)
        ctx.scale(pop, pop)
        look.draw(ctx, item.size, item.color, look.tumble ? Math.max(0.08, Math.abs(Math.cos(item.flip))) : 1)
        ctx.restore()
      }
      return alive
    },
  }
}
