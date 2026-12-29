/** Land, sky and what grows on it. */
import { FX, withAlpha } from '../../../lib/fx-palette'
import { disc, noise, type Paint, poly, rect, row, shade, wave } from './layer-kit'

export const NATURE_LAYERS = {
  hills: (g, s, y, h) => wave(g, s, y, h, 2, false),
  dunes: (g, s, y, h) => {
    wave(g, s, y, h, 1, false)
    shade(g, 0.16, () => {
      g.fillStyle = FX.ink
      wave(g, s, y, h * 0.55, 2, false)
    })
  },
  peaks: (g, s, y, h) => {
    const base = g.fillStyle
    row(4, s, (x, w, i) => {
      const top = y - h * (0.7 + noise(i) * 0.3)
      g.fillStyle = base
      poly(g, [
        [x - w * 0.12, y],
        [x + w * 0.5, top],
        [x + w * 1.12, y],
      ])
      g.fillStyle = FX.snow
      poly(g, [
        [x + w * 0.35, top + h * 0.17],
        [x + w * 0.5, top],
        [x + w * 0.65, top + h * 0.17],
        [x + w * 0.56, top + h * 0.13],
        [x + w * 0.5, top + h * 0.2],
        [x + w * 0.43, top + h * 0.13],
      ])
    })
  },
  palms: (g, s, y, h) => {
    const base = g.fillStyle
    row(5, s, (x, w, i) => {
      const tall = h * (0.75 + noise(i) * 0.25)
      const [cx, top] = [x + w * 0.5, y - tall]
      g.fillStyle = g.strokeStyle = base
      g.lineWidth = w * 0.08
      g.beginPath()
      g.moveTo(cx - w * 0.08, y)
      g.quadraticCurveTo(cx - w * 0.14, y - tall * 0.5, cx, top)
      g.stroke()
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * (0.02 + (k / 6) * 0.96)
        const [dx, dy] = [Math.cos(a) * w * 0.52, Math.sin(a) * w * 0.3]
        g.beginPath()
        g.moveTo(cx, top)
        g.quadraticCurveTo(cx + dx * 0.6, top + dy * 1.5 - 4, cx + dx, top + dy + w * 0.2)
        g.quadraticCurveTo(cx + dx * 0.45, top + dy + 4, cx, top)
        g.fill()
      }
    })
  },
  pines: (g, s, y, h) =>
    row(8, s, (x, w, i) => {
      const tall = h * (0.65 + noise(i + 2) * 0.35)
      for (let k = 0; k < 3; k++) {
        const [top, wide] = [y - tall + k * tall * 0.24, w * (0.34 + k * 0.16)]
        poly(g, [
          [x + w / 2 - wide, top + tall * 0.42],
          [x + w / 2, top],
          [x + w / 2 + wide, top + tall * 0.42],
        ])
      }
      rect(g, x + w * 0.45, y - tall * 0.16, w * 0.1, tall * 0.16)
    }),
  trees: (g, s, y, h) => {
    const base = g.fillStyle
    row(5, s, (x, w, i) => {
      const tall = h * (0.75 + noise(i + 5) * 0.25)
      rect(g, x + w * 0.44, y - tall * 0.5, w * 0.12, tall * 0.5, FX.wood)
      g.fillStyle = base
      disc(g, x + w * 0.5, y - tall * 0.72, w * 0.32)
      disc(g, x + w * 0.28, y - tall * 0.55, w * 0.24)
      disc(g, x + w * 0.73, y - tall * 0.55, w * 0.24)
    })
  },
  blocks: (g, s, y, h) => {
    const base = g.fillStyle as string
    row(12, s, (x, w, i) => {
      const tall = Math.max(1, Math.round((0.3 + noise(i + 1) * 0.7) * (h / w)))
      for (let k = 0; k < tall; k++) {
        rect(g, x, y - (k + 1) * w, w + 1, w + 1, base)
        shade(g, noise(i * 9 + k) * 0.22, () => rect(g, x, y - (k + 1) * w, w + 1, w + 1, FX.ink))
      }
      rect(g, x, y - tall * w, w + 1, w * 0.28, FX.leaf)
    })
  },
  stars: (g, s, y, h) => {
    for (let i = 0; i < 90; i++) disc(g, noise(i) * s, y - noise(i + 200) * h, 1 + noise(i + 400) * 2.6)
  },
  clouds: (g, s, y, h) =>
    row(4, s, (x, w, i) => {
      const [cx, cy] = [x + w * 0.5, y - h * (0.2 + noise(i + 6) * 0.75)]
      for (const [dx, dy, r] of [
        [-0.2, 0, 0.12],
        [0, -0.05, 0.17],
        [0.2, 0, 0.13],
      ] as const)
        disc(g, cx + dx * w, cy + dy * w, r * w)
    }),
  sun: (g, s, y, h) => {
    // One in view at rest, and one more for a world that scrolls.
    for (const x of [0.16, 0.66]) {
      shade(g, 0.25, () => disc(g, s * x, y - h, s * 0.12))
      disc(g, s * x, y - h, s * 0.085)
    }
  },
  sea: (g, s, y, h) => {
    rect(g, 0, y - h, s, h)
    shade(g, 0.5, () => {
      for (let i = 0; i < 26; i++) rect(g, noise(i) * s * 0.9, y - noise(i + 50) * h, s * 0.07, 4, FX.white)
    })
  },
  graves: (g, s, y, h) =>
    row(6, s, (x, w, i) => {
      const tall = h * (0.5 + noise(i + 7) * 0.5)
      if (i % 2) {
        rect(g, x + w * 0.42, y - tall, w * 0.16, tall)
        rect(g, x + w * 0.22, y - tall * 0.78, w * 0.56, tall * 0.16)
        return
      }
      rect(g, x + w * 0.24, y - tall * 0.6, w * 0.52, tall * 0.6)
      disc(g, x + w * 0.5, y - tall * 0.6, w * 0.26)
    }),
  sweets: (g, s, y, h) =>
    row(9, s, (x, w, i) => {
      const colors = [FX.pink, FX.lemon, FX.mint, FX.sky, FX.violet, FX.orange]
      const tall = h * (0.4 + noise(i + 3) * 0.6)
      rect(g, x + w * 0.46, y - tall, w * 0.08, tall, FX.white)
      g.fillStyle = colors[i % 6]
      disc(g, x + w * 0.5, y - tall, w * 0.4)
      g.fillStyle = withAlpha(FX.white, 0.55)
      disc(g, x + w * 0.4, y - tall - w * 0.12, w * 0.12)
    }),
} satisfies Record<string, Paint>
