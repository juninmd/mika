import { FX } from '../../../lib/fx-palette'
import { rand } from '../scene-kit'
import { type Burst, type BurstOrigin, clamp01, layer, slam } from './burst-kit'

const SECONDS = 3.6

/** Lipstick print: two lips, with the fine vertical creases left unprinted. */
function paintLips(size: number): HTMLCanvasElement {
  const { canvas, g } = layer(size, size)
  if (!g) return canvas
  g.translate(size / 2, size / 2)
  g.scale(size / 100, size / 100)
  g.fillStyle = FX.lipstick
  g.beginPath()
  g.moveTo(-42, -3)
  g.bezierCurveTo(-30, -18, -16, -28, -8, -25)
  g.quadraticCurveTo(-2, -22, 0, -18)
  g.quadraticCurveTo(2, -22, 8, -25)
  g.bezierCurveTo(16, -28, 30, -18, 42, -3)
  g.bezierCurveTo(26, -7, 10, -6, 0, -3)
  g.bezierCurveTo(-10, -6, -26, -7, -42, -3)
  g.fill()
  g.beginPath()
  g.moveTo(-39, 2)
  g.bezierCurveTo(-24, 1, -10, 2, 0, 4)
  g.bezierCurveTo(10, 2, 24, 1, 39, 2)
  g.bezierCurveTo(28, 21, 13, 28, 0, 28)
  g.bezierCurveTo(-13, 28, -28, 21, -39, 2)
  g.fill()
  g.globalCompositeOperation = 'destination-out'
  g.lineCap = 'round'
  for (let i = 0; i < 40; i++) {
    const x = rand(-37, 37)
    const top = Math.random() < 0.5
    const y = top ? rand(-20, -7) : rand(5, 20)
    g.globalAlpha = rand(0.25, 0.8)
    g.lineWidth = rand(0.4, 1.3)
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x * 1.03, y + 3, x * 1.05, y + rand(3, 8))
    g.stroke()
  }
  return canvas
}

/** The blown kiss lands and leaves its mark on the glass. */
export function createKiss({ x, y, unit }: BurstOrigin): Burst {
  const lips = paintLips(unit * 0.42)
  const tilt = rand(-0.3, 0.3)
  let age = 0
  return {
    wet: true,
    step(ctx, dt) {
      age += dt
      const size = lips.width * (1.5 - 0.5 * slam(age / 0.16))
      ctx.save()
      ctx.globalAlpha = 0.92 * clamp01(age / 0.05) * clamp01((SECONDS - age) / 1.1)
      ctx.translate(x, y)
      ctx.rotate(tilt)
      ctx.drawImage(lips, -size / 2, -size / 2, size, size)
      ctx.restore()
      return age < SECONDS
    },
  }
}
