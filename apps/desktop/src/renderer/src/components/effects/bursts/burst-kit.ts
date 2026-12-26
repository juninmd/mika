import { rand } from '../scene-kit'

/** One hit on the glass. `step` paints this frame and says whether there is more to come. */
export interface Burst {
  /** Stays stuck to the glass, so the pointer can wipe it off. */
  wet?: boolean
  step(ctx: CanvasRenderingContext2D, dt: number, width: number, height: number): boolean
}

export interface BurstOrigin {
  /** Pixels. */
  x: number
  y: number
  /** Shorter side of the window (px): everything is sized from it. */
  unit: number
  /** 0..1: how many particles this machine should pay for. */
  density: number
  text?: string
}

export const clamp01 = (t: number): number => Math.min(1, Math.max(0, t))
/** Out fast, past the mark, and back: an impact. */
export const slam = (t: number): number => {
  const x = clamp01(t) - 1
  return 1 + 2.4 * x ** 3 + 1.4 * x ** 2
}
export const easeOut = (t: number): number => 1 - (1 - clamp01(t)) ** 3
export const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]

export function layer(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D | null } {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return { canvas, g: canvas.getContext('2d') }
}

export function disc(g: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  g.beginPath()
  g.arc(x, y, Math.max(0, radius), 0, Math.PI * 2)
  g.fill()
}

/**
 * Outline of something wet that hit hard: an uneven body with rounded fingers of every length, never a gear.
 * `rough` 0..1 sets how far the fingers reach.
 */
export function splashPath(g: CanvasRenderingContext2D, x: number, y: number, radius: number, rough: number): void {
  const waves = [2, 3, 5].map((k) => ({ k, phase: rand(0, Math.PI * 2), high: rand(0.03, 0.09) }))
  const count = Math.round(rand(9, 14))
  const fingers = Array.from({ length: count }, (_, i) => ({
    at: ((i + rand(-0.38, 0.38)) / count) * Math.PI * 2,
    wide: rand(0.05, 0.11),
    long: rough * rand(0.15, 1) ** 1.6 * 1.5,
  }))
  const steps = 180
  g.beginPath()
  for (let i = 0; i < steps; i++) {
    const angle = (i / steps) * Math.PI * 2
    let reach = 0.9
    for (const { k, phase, high } of waves) reach += Math.sin(angle * k + phase) * high
    for (const { at, wide, long } of fingers) {
      const off = Math.atan2(Math.sin(angle - at), Math.cos(angle - at)) / wide
      reach += long * Math.exp(-off * off * 0.5)
    }
    g.lineTo(x + Math.cos(angle) * reach * radius, y + Math.sin(angle) * reach * radius)
  }
  g.closePath()
}

/** Tapered streak with a drop on its tip, thrown from the centre. */
export function streak(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  from: number,
  to: number,
  width: number,
): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
  g.beginPath()
  g.moveTo(x + cos * from - sin * width, y + sin * from + cos * width)
  g.quadraticCurveTo(x + cos * to * 0.7, y + sin * to * 0.7, x + cos * to, y + sin * to)
  g.quadraticCurveTo(x + cos * to * 0.7, y + sin * to * 0.7, x + cos * from + sin * width, y + sin * from - cos * width)
  g.fill()
  disc(g, x + cos * to, y + sin * to, width * 0.62)
}
