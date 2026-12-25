import { FX } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { layer, splashPath, streak } from './burst-kit'
import type { SplatterLook } from './splatter-looks'

/** Splash whose shape is painted once: base colour, darker rim, wet light from the top left. */
export function paintSplash(look: SplatterLook, radius: number, streaks: number, color: string): HTMLCanvasElement {
  const size = radius * 5
  const { canvas, g } = layer(size, size)
  if (!g) return canvas
  const mid = size / 2
  g.fillStyle = color
  splashPath(g, mid, mid, radius, look.rough)
  g.fill()
  for (let i = 0; i < streaks; i++) {
    const angle = rand(0, Math.PI * 2)
    streak(g, mid, mid, angle, radius * 0.7, radius * rand(1.1, 2.3), radius * rand(0.02, 0.075))
  }
  const shape = layer(size, size)
  shape.g?.drawImage(canvas, 0, 0)
  const edge = Math.max(1.5, radius * 0.045)
  shade(g, shape.canvas, look.dark, -edge, -edge, 0.5)
  shade(g, shape.canvas, look.light, edge * 0.8, edge * 0.8, 0.55)
  g.globalCompositeOperation = 'source-atop'
  const core = g.createRadialGradient(mid - radius * 0.2, mid - radius * 0.25, 0, mid, mid, radius * 1.1)
  core.addColorStop(0, look.light)
  core.addColorStop(0.5, color)
  core.addColorStop(1, look.dark)
  g.globalAlpha = 0.42
  g.fillStyle = core
  g.fillRect(0, 0, size, size)
  g.globalAlpha = 1
  if (look.seeds) paintSeeds(g, mid, radius)
  g.globalAlpha = 0.75
  g.fillStyle = FX.white
  for (let i = 0; i < 7; i++) {
    const [angle, reach] = [rand(2.6, 4.9), radius * rand(0.35, 0.85)]
    g.beginPath()
    const [x, y] = [mid + Math.cos(angle) * reach, mid + Math.sin(angle) * reach]
    g.ellipse(x, y, radius * rand(0.03, 0.1), radius * rand(0.015, 0.035), angle + Math.PI / 2, 0, Math.PI * 2)
    g.fill()
  }
  return canvas
}

/** Rim of `color` on the side the shape was shifted away from: cheap bevel, no blur filter (WebKit lacks it). */
function shade(
  g: CanvasRenderingContext2D,
  shape: HTMLCanvasElement,
  color: string,
  dx: number,
  dy: number,
  alpha: number,
): void {
  const rim = layer(shape.width, shape.height)
  if (!rim.g) return
  rim.g.drawImage(shape, 0, 0)
  rim.g.globalCompositeOperation = 'destination-out'
  rim.g.drawImage(shape, dx, dy)
  rim.g.globalCompositeOperation = 'source-in'
  rim.g.fillStyle = color
  rim.g.fillRect(0, 0, shape.width, shape.height)
  g.globalCompositeOperation = 'source-atop'
  g.globalAlpha = alpha
  g.drawImage(rim.canvas, 0, 0)
  g.globalAlpha = 1
}

function paintSeeds(g: CanvasRenderingContext2D, mid: number, radius: number): void {
  for (let i = 0; i < 26; i++) {
    const [angle, reach] = [rand(0, Math.PI * 2), radius * rand(0.1, 0.95)]
    const [x, y] = [mid + Math.cos(angle) * reach, mid + Math.sin(angle) * reach]
    g.fillStyle = FX.tomatoDeep
    g.beginPath()
    g.ellipse(x, y + radius * 0.012, radius * 0.05, radius * 0.032, angle, 0, Math.PI * 2)
    g.fill()
    g.fillStyle = FX.seed
    g.beginPath()
    g.ellipse(x, y, radius * 0.042, radius * 0.025, angle, 0, Math.PI * 2)
    g.fill()
  }
}
