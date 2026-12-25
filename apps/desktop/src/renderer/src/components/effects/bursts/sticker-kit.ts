import { FX } from '../../../lib/fx-palette'

/** Paints inside a 100 × 100 box centred on the origin. */
export type Sticker = (g: CanvasRenderingContext2D) => void
type G = CanvasRenderingContext2D
type Points = readonly (readonly [number, number])[]

export function dot(g: G, x: number, y: number, radius: number, color: string, flat = 1, turn = 0): void {
  g.fillStyle = color
  g.beginPath()
  g.ellipse(x, y, radius, radius * flat, turn, 0, Math.PI * 2)
  g.fill()
}

export function block(g: G, x: number, y: number, w: number, h: number, color: string, round = 0): void {
  g.fillStyle = color
  g.beginPath()
  g.roundRect(x, y, w, h, round)
  g.fill()
}

export function shape(g: G, color: string, points: Points): void {
  g.fillStyle = color
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.closePath()
  g.fill()
}

export function line(g: G, color: string, width: number, points: Points): void {
  g.strokeStyle = color
  g.lineWidth = width
  g.lineCap = g.lineJoin = 'round'
  g.beginPath()
  for (const [x, y] of points) g.lineTo(x, y)
  g.stroke()
}

/** Part of a disc between two angles (radians, 0 to the right, clockwise). */
export function wedge(g: G, x: number, y: number, radius: number, from: number, to: number, color: string): void {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(x, y)
  g.arc(x, y, radius, from, to)
  g.closePath()
  g.fill()
}

export function ring(g: G, x: number, y: number, radius: number, width: number, color: string): void {
  g.strokeStyle = color
  g.lineWidth = width
  g.beginPath()
  g.arc(x, y, radius, 0, Math.PI * 2)
  g.stroke()
}

export function heart(g: G, x: number, y: number, s: number, color: string = FX.rose): void {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(x, y + s)
  g.bezierCurveTo(x - s * 1.6, y - s * 0.1, x - s * 0.8, y - s * 1.2, x, y - s * 0.4)
  g.bezierCurveTo(x + s * 0.8, y - s * 1.2, x + s * 1.6, y - s * 0.1, x, y + s)
  g.fill()
}

export const mirrored = (paint: (side: 1 | -1) => void): void => {
  paint(1)
  paint(-1)
}
