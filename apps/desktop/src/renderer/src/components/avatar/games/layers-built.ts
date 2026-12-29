/** What people build: towns, tracks, boards. */
import { FX, withAlpha } from '../../../lib/fx-palette'
import { disc, noise, type Paint, poly, rect, row, shade, windows } from './layer-kit'

export const BUILT_LAYERS = {
  city: (g, s, y, h) => {
    const base = g.fillStyle
    row(9, s, (x, w, i) => {
      const top = y - h * (0.45 + noise(i + 3) * 0.55)
      rect(g, x, top, w * 0.94, y - top, base as string)
      windows(g, x, top, w, y, i * 13, withAlpha(FX.seed, 0.85))
    })
  },
  neon: (g, s, y, h, color) => {
    row(8, s, (x, w, i) => {
      const top = y - h * (0.5 + noise(i + 9) * 0.5)
      rect(g, x, top, w * 0.96, y - top, FX.ink)
      rect(g, x, top, w * 0.96, 5, i % 2 ? color : FX.mint)
      windows(g, x, top + 12, w, y, i * 5, i % 3 ? color : FX.lemon)
      rect(g, x + w * 0.76, top + 34, w * 0.14, h * 0.22, i % 2 ? FX.pink : FX.sky)
    })
  },
  castle: (g, s, y, h) => {
    rect(g, s * 0.12, y - h * 0.5, s * 0.76, h * 0.5)
    for (const [x, tall] of [
      [0.1, 0.8],
      [0.34, 1],
      [0.56, 0.9],
      [0.78, 0.74],
    ] as const) {
      rect(g, s * x, y - h * tall * 0.78, s * 0.12, h * tall * 0.78)
      poly(g, [
        [s * (x - 0.02), y - h * tall * 0.76],
        [s * (x + 0.06), y - h * tall],
        [s * (x + 0.14), y - h * tall * 0.76],
      ])
    }
    for (const x of [0.15, 0.39, 0.61, 0.83]) rect(g, s * x, y - h * 0.44, s * 0.022, h * 0.1, FX.seed)
  },
  ruins: (g, s, y, h) =>
    row(6, s, (x, w, i) => {
      const tall = h * (0.45 + noise(i + 8) * 0.55)
      rect(g, x + w * 0.3, y - tall, w * 0.34, tall)
      if (i % 2) rect(g, x + w * 0.2, y - tall, w * 0.98, h * 0.09)
      rect(g, x + w * 0.22, y - tall - h * 0.03, w * 0.5, h * 0.05)
    }),
  crates: (g, s, y, h) => {
    const base = g.fillStyle as string
    row(4, s, (x, w, i) => {
      for (let k = 0; k < 1 + (i % 2); k++) {
        const [top, side] = [y - (k + 1) * h * 0.46, w * 0.86]
        rect(g, x + w * 0.06, top, side, h * 0.45, base)
        shade(g, 0.28, () => {
          for (let v = 0; v < 6; v++) rect(g, x + w * 0.06 + (v + 0.5) * (side / 6), top, side / 16, h * 0.45, FX.ink)
        })
      }
    })
  },
  town: (g, s, y, h) => {
    const base = g.fillStyle as string
    row(5, s, (x, w, i) => {
      const top = y - h * (0.6 + noise(i + 4) * 0.4)
      rect(g, x, top, w, y - top, base)
      shade(g, 0.12 + (i % 2) * 0.1, () => rect(g, x, top, w, y - top, FX.ink))
      shade(g, 0.65, () => {
        rect(g, x + w * 0.35, y - h * 0.3, w * 0.3, h * 0.3, FX.ink)
        disc(g, x + w * 0.5, y - h * 0.3, w * 0.15)
        rect(g, x + w * 0.16, top + h * 0.12, w * 0.14, h * 0.1)
        rect(g, x + w * 0.68, top + h * 0.12, w * 0.14, h * 0.1)
      })
    })
  },
  houses: (g, s, y, h) => {
    const base = g.fillStyle as string
    row(4, s, (x, w, i) => {
      rect(g, x + w * 0.12, y - h * 0.52, w * 0.76, h * 0.52, i % 2 ? FX.cream : FX.creamShade)
      g.fillStyle = base
      poly(g, [
        [x, y - h * 0.5],
        [x + w * 0.5, y - h],
        [x + w, y - h * 0.5],
      ])
      rect(g, x + w * 0.42, y - h * 0.28, w * 0.18, h * 0.28, FX.wood)
      rect(g, x + w * 0.2, y - h * 0.38, w * 0.14, h * 0.13, FX.sky)
      rect(g, x + w * 0.67, y - h * 0.38, w * 0.14, h * 0.13, FX.sky)
    })
  },
  bricks: (g, s, y, h) => {
    rect(g, 0, y - h, s, h)
    shade(g, 0.3, () => {
      g.fillStyle = FX.ink
      const [tall, wide] = [s / 16, s / 8]
      for (let r = 0; r * tall < h; r++) {
        rect(g, 0, y - r * tall - 2, s, 4)
        row(8, s, (x) => rect(g, x + (r % 2) * wide * 0.5, y - (r + 1) * tall, 4, tall))
      }
    })
  },
  stadium: (g, s, y, h) => {
    rect(g, 0, y - h * 0.7, s, h * 0.7)
    row(60, s, (x, w, i) => {
      for (let k = 0; k < 7; k++) {
        g.fillStyle = [FX.white, FX.tomato, FX.lemon, FX.sky, FX.dough][Math.floor(noise(i * 7 + k) * 5)]
        shade(g, 0.75, () => disc(g, x + (k % 2) * w * 0.5, y - h * (0.16 + k * 0.075), w * 0.34))
      }
    })
    row(4, s, (x, w) => {
      rect(g, x + w * 0.48, y - h * 0.98, w * 0.05, h * 0.3, FX.steelDeep)
      rect(g, x + w * 0.3, y - h, w * 0.4, h * 0.1, FX.bolt)
    })
    rect(g, 0, y - h * 0.12, s, h * 0.12, FX.waterDeep)
  },
  road: (g, s, y, h) => {
    rect(g, 0, y - h, s, h)
    row(6, s, (x, w) => rect(g, x, y - h * 0.55, w * 0.55, h * 0.1, FX.lemon))
    rect(g, 0, y - h, s, h * 0.05, FX.white)
  },
  grid: (g, s, y, h, color) => {
    g.strokeStyle = color
    g.lineWidth = 3
    for (let k = 0; k <= 8; k++) {
      const at = y - h * (1 - (k / 8) ** 2)
      g.beginPath()
      g.moveTo(0, at)
      g.lineTo(s, at)
      g.stroke()
    }
    row(12, s, (x) => {
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x, y - h)
      g.stroke()
    })
  },
  board: (g, s, y, h) => {
    row(12, s, (x, w, i) => {
      for (let k = 0; k * w < h; k++) shade(g, (i + k) % 2 ? 0.2 : 0.45, () => rect(g, x, y - (k + 1) * w, w, w))
    })
  },
  maze: (g, s, y, h, color) => {
    g.strokeStyle = color
    g.lineWidth = 7
    g.lineJoin = 'round'
    row(6, s, (x, w, i) => {
      for (let k = 0; k * w < h; k++) {
        const [a, b] = [x + w * 0.2, y - (k + 1) * w + w * 0.2]
        g.strokeRect(a, b, w * 0.6, (i + k) % 3 ? w * 0.6 : w * 0.25)
      }
    })
  },
  panels: (g, s, y, h) => {
    rect(g, 0, y - h, s, h)
    row(6, s, (x, w, i) => {
      shade(g, 0.35, () => {
        rect(g, x, y - h, 6, h, FX.ink)
        rect(g, x, y - h * 0.62, w, 6, FX.ink)
        rect(g, x + w * 0.2, y - h * 0.5, w * 0.6, h * 0.34, FX.ink)
      })
      rect(g, x + w * 0.24, y - h * 0.8, w * 0.52, 9, i % 2 ? FX.mint : FX.flame)
    })
  },
} satisfies Record<string, Paint>
