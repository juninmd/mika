import type * as THREE from 'three'
import { FX, withAlpha } from '../../../lib/fx-palette'
import { paint } from './prop-kit'

type Draw = (g: CanvasRenderingContext2D, s: number) => void

function heart(g: CanvasRenderingContext2D, s: number): void {
  g.beginPath()
  g.moveTo(s * 0.5, s * 0.88)
  g.bezierCurveTo(-s * 0.12, s * 0.5, s * 0.16, s * 0.02, s * 0.5, s * 0.3)
  g.bezierCurveTo(s * 0.84, s * 0.02, s * 1.12, s * 0.5, s * 0.5, s * 0.88)
  g.fill()
}

/** Star or gleam: `points` tips, `waist` is how deep the valleys go. */
function star(g: CanvasRenderingContext2D, s: number, points: number, waist: number): void {
  g.beginPath()
  for (let i = 0; i < points * 2; i++) {
    const angle = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2
    const radius = s * 0.48 * (i % 2 ? waist : 1)
    g.lineTo(s / 2 + Math.cos(angle) * radius, s / 2 + Math.sin(angle) * radius)
  }
  g.closePath()
  g.fill()
}

function halo(g: CanvasRenderingContext2D, s: number, core: number): void {
  const light = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2)
  light.addColorStop(0, FX.white)
  light.addColorStop(core, withAlpha(FX.white, 0.75))
  light.addColorStop(1, withAlpha(FX.white, 0))
  g.fillStyle = light
  g.fillRect(0, 0, s, s)
}

/** Popcorn: `[x, y, radius]` of each puff. */
const PUFFS = [
  [0.34, 0.36, 0.22],
  [0.66, 0.34, 0.2],
  [0.7, 0.64, 0.22],
  [0.36, 0.68, 0.21],
  [0.52, 0.5, 0.2],
] as const
const PIXEL_HEART = ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...'] as const

/** White shapes: each particle brings its own colour. */
const SPRITES = {
  heart,
  star: (g, s) => star(g, s, 5, 0.46),
  gleam: (g, s) => star(g, s, 4, 0.14),
  glow: (g, s) => halo(g, s, 0.25),
  puff: (g, s) => halo(g, s, 0.55),
  snow: (g, s) => {
    g.strokeStyle = FX.white
    g.lineWidth = s * 0.07
    g.lineCap = 'round'
    for (let i = 0; i < 6; i++) {
      g.save()
      g.translate(s / 2, s / 2)
      g.rotate((i * Math.PI) / 3)
      g.beginPath()
      g.moveTo(0, 0)
      g.lineTo(0, -s * 0.44)
      g.moveTo(-s * 0.12, -s * 0.36)
      g.lineTo(0, -s * 0.24)
      g.lineTo(s * 0.12, -s * 0.36)
      g.stroke()
      g.restore()
    }
  },
  drop: (g, s) => {
    g.beginPath()
    g.moveTo(s * 0.5, s * 0.06)
    g.quadraticCurveTo(s * 0.86, s * 0.6, s * 0.5, s * 0.94)
    g.quadraticCurveTo(s * 0.14, s * 0.6, s * 0.5, s * 0.06)
    g.fill()
  },
  petal: (g, s) => {
    g.beginPath()
    g.moveTo(s * 0.5, s * 0.96)
    g.quadraticCurveTo(-s * 0.05, s * 0.5, s * 0.32, s * 0.08)
    g.lineTo(s * 0.5, s * 0.22)
    g.lineTo(s * 0.68, s * 0.08)
    g.quadraticCurveTo(s * 1.05, s * 0.5, s * 0.5, s * 0.96)
    g.fill()
  },
  paper: (g, s) => g.fillRect(s * 0.18, s * 0.3, s * 0.64, s * 0.4),
  note: (g, s) => {
    g.beginPath()
    g.ellipse(s * 0.3, s * 0.78, s * 0.17, s * 0.12, -0.35, 0, Math.PI * 2)
    g.ellipse(s * 0.76, s * 0.68, s * 0.17, s * 0.12, -0.35, 0, Math.PI * 2)
    g.fill()
    g.fillRect(s * 0.4, s * 0.16, s * 0.07, s * 0.62)
    g.fillRect(s * 0.86, s * 0.08, s * 0.07, s * 0.6)
    g.beginPath()
    g.moveTo(s * 0.4, s * 0.16)
    g.lineTo(s * 0.93, s * 0.06)
    g.lineTo(s * 0.93, s * 0.24)
    g.lineTo(s * 0.4, s * 0.34)
    g.fill()
  },
  bubble: (g, s) => {
    const film = g.createRadialGradient(s / 2, s / 2, s * 0.26, s / 2, s / 2, s * 0.48)
    film.addColorStop(0, withAlpha(FX.white, 0.04))
    film.addColorStop(0.72, withAlpha(FX.sky, 0.28))
    film.addColorStop(0.9, withAlpha(FX.pink, 0.8))
    film.addColorStop(1, withAlpha(FX.white, 0.95))
    g.fillStyle = film
    g.beginPath()
    g.arc(s / 2, s / 2, s * 0.48, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = withAlpha(FX.white, 0.95)
    g.beginPath()
    g.ellipse(s * 0.34, s * 0.3, s * 0.1, s * 0.055, -0.8, 0, Math.PI * 2)
    g.ellipse(s * 0.68, s * 0.7, s * 0.045, s * 0.03, -0.8, 0, Math.PI * 2)
    g.fill()
  },
  kernel: (g, s) => {
    for (const [x, y, r] of PUFFS) {
      g.beginPath()
      g.arc(x * s, y * s, r * s, 0, Math.PI * 2)
      g.fill()
    }
    g.fillStyle = FX.gold
    g.beginPath()
    g.arc(s * 0.52, s * 0.56, s * 0.1, 0, Math.PI * 2)
    g.fill()
  },
  pixel: (g, s) => {
    PIXEL_HEART.forEach((row, y) => {
      for (let x = 0; x < row.length; x++)
        if (row[x] === '#') g.fillRect((x * s) / 7, ((y + 0.5) * s) / 7, s / 7 + 1, s / 7 + 1)
    })
  },
  zed: (g, s) => {
    g.lineWidth = s * 0.15
    g.lineCap = g.lineJoin = 'round'
    g.strokeStyle = FX.white
    g.beginPath()
    g.moveTo(s * 0.24, s * 0.2)
    g.lineTo(s * 0.76, s * 0.2)
    g.lineTo(s * 0.24, s * 0.8)
    g.lineTo(s * 0.76, s * 0.8)
    g.stroke()
  },
  chevron: (g, s) => {
    g.beginPath()
    g.moveTo(s * 0.5, s * 0.12)
    g.lineTo(s * 0.92, s * 0.56)
    g.lineTo(s * 0.92, s * 0.86)
    g.lineTo(s * 0.5, s * 0.44)
    g.lineTo(s * 0.08, s * 0.86)
    g.lineTo(s * 0.08, s * 0.56)
    g.fill()
  },
} satisfies Record<string, Draw>

export type SpriteId = keyof typeof SPRITES

export function spriteTexture(id: SpriteId): THREE.CanvasTexture {
  return paint(128, (g, s) => {
    g.fillStyle = FX.white
    SPRITES[id](g, s)
  })
}
