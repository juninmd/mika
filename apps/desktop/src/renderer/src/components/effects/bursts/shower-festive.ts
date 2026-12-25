import { FX } from '../../../lib/fx-palette'
import { disc } from './burst-kit'
import type { ShowerDraw, ShowerLook } from './burst-shower'

const gift: ShowerDraw = (g, s, color) => {
  g.fillStyle = color
  g.fillRect(-s * 0.4, -s * 0.22, s * 0.8, s * 0.62)
  g.fillRect(-s * 0.46, -s * 0.34, s * 0.92, s * 0.2)
  const ribbon = color === FX.gold ? FX.cherry : FX.gold
  g.fillStyle = g.strokeStyle = ribbon
  g.fillRect(-s * 0.08, -s * 0.34, s * 0.16, s * 0.74)
  g.lineWidth = s * 0.08
  for (const side of [-1, 1]) {
    g.beginPath()
    g.ellipse(side * s * 0.15, -s * 0.42, s * 0.14, s * 0.09, side * 0.5, 0, Math.PI * 2)
    g.stroke()
  }
}

const egg: ShowerDraw = (g, s, color) => {
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, -s * 0.5)
  g.bezierCurveTo(s * 0.32, -s * 0.5, s * 0.52, s * 0.42, 0, s * 0.44)
  g.bezierCurveTo(-s * 0.52, s * 0.42, -s * 0.32, -s * 0.5, 0, -s * 0.5)
  g.fill()
  g.strokeStyle = FX.white
  g.lineWidth = s * 0.07
  g.lineJoin = 'round'
  g.beginPath()
  for (let i = 0; i <= 6; i++) g.lineTo((-0.33 + i * 0.11) * s, s * (i % 2 ? 0 : 0.11))
  g.stroke()
  g.fillStyle = FX.white
  for (const x of [-0.12, 0.12]) disc(g, x * s, -s * 0.19, s * 0.045)
}

/** Wings beat with `flip`, so the flock never moves as one. */
const bat: ShowerDraw = (g, s, color, flip) => {
  const lift = (flip - 0.5) * s * 0.5
  g.fillStyle = color
  for (const side of [-1, 1]) {
    g.beginPath()
    g.moveTo(0, -s * 0.06)
    g.quadraticCurveTo(side * s * 0.3, -s * 0.2 - lift, side * s * 0.62, -s * 0.06 - lift)
    g.quadraticCurveTo(side * s * 0.46, s * 0.02 - lift * 0.4, side * s * 0.42, s * 0.14 - lift * 0.4)
    g.quadraticCurveTo(side * s * 0.3, s * 0.02, side * s * 0.2, s * 0.17)
    g.quadraticCurveTo(side * s * 0.1, s * 0.06, 0, s * 0.18)
    g.fill()
    g.beginPath()
    g.moveTo(side * s * 0.015, -s * 0.12)
    g.lineTo(side * s * 0.075, -s * 0.27)
    g.lineTo(side * s * 0.11, -s * 0.09)
    g.fill()
  }
  g.beginPath()
  g.ellipse(0, 0, s * 0.105, s * 0.17, 0, 0, Math.PI * 2)
  g.fill()
  g.fillStyle = FX.lemon
  for (const x of [-0.045, 0.045]) disc(g, x * s, -s * 0.06, s * 0.021)
}

/** What each date scatters over the window. */
export const FESTIVE_LOOKS = {
  gifts: {
    draw: gift,
    colors: [FX.cherry, FX.leaf, FX.gold, FX.sky, FX.pink],
    count: 24,
    size: [0.09, 0.17],
    speed: [0.6, 1.7],
    gravity: 1.8,
    drag: 0.6,
    life: [1.7, 2.7],
    spin: 3,
    tumble: 0,
  },
  eggs: {
    draw: egg,
    colors: [FX.pink, FX.sky, FX.lemon, FX.mint, FX.violet],
    count: 30,
    size: [0.07, 0.13],
    speed: [0.6, 1.8],
    gravity: 1.8,
    drag: 0.6,
    life: [1.7, 2.7],
    spin: 4,
    tumble: 0,
  },
  bats: {
    draw: bat,
    colors: [FX.violetDeep, FX.ink, FX.storm],
    count: 26,
    size: [0.1, 0.24],
    speed: [0.5, 1.5],
    gravity: -0.55,
    drag: 0.7,
    life: [1.6, 2.8],
    spin: 0.3,
    tumble: 15,
    level: true,
  },
  embers: {
    draw: (g, s, color) => {
      g.fillStyle = color
      disc(g, 0, 0, s * 0.5)
    },
    colors: [FX.flame, FX.orange, FX.gold, FX.flameCore],
    count: 70,
    size: [0.006, 0.016],
    speed: [0.1, 0.8],
    gravity: -0.5,
    drag: 1.3,
    life: [1.2, 2.8],
    spin: 0,
    tumble: 0,
    rising: true,
  },
} satisfies Record<string, ShowerLook>
