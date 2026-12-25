import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { block, dot, heart, line, type Sticker, shape, wedge } from './sticker-kit'

export const SNACK_STICKERS = {
  ramen: (g) => {
    line(g, FX.wood, 4, [
      [10, -8],
      [38, -46],
    ])
    line(g, FX.wood, 4, [
      [18, -8],
      [46, -42],
    ])
    dot(g, 0, -4, 42, FX.crust, 0.26)
    for (let i = 0; i < 5; i++) dot(g, -24 + i * 9, -6 + (i % 2) * 4, 9, FX.seed, 0.4)
    dot(g, 20, -6, 9, FX.white, 0.7)
    dot(g, 20, -6, 4.5, FX.gold, 0.7)
    wedge(g, 0, -3, 44, 0, Math.PI, FX.tomato)
    block(g, -18, 36, 36, 8, FX.tomatoDeep, 3)
  },
  'ice-cream': (g) => {
    shape(g, FX.crust, [
      [-20, 2],
      [20, 2],
      [0, 48],
    ])
    dot(g, 0, -4, 23, FX.mint)
    dot(g, 0, -26, 19, FX.pink)
    dot(g, 2, -47, 5, FX.cherry)
  },
  popcorn: (g) => {
    for (let i = 0; i < 11; i++)
      dot(g, -26 + (i % 6) * 10.5, -16 - Math.floor(i / 6) * 11, 9, i % 3 ? FX.cream : FX.seed)
    for (let i = 0; i < 6; i++) {
      const at = (y: number, n: number) => (-30 + n * 10) * (1 - (y + 12) * 0.0045)
      shape(g, i % 2 ? FX.white : FX.rose, [
        [at(-12, i), -12],
        [at(-12, i + 1), -12],
        [at(46, i + 1), 46],
        [at(46, i), 46],
      ])
    }
  },
  'birthday-cake': (g) => {
    for (let i = 0; i < 3; i++) {
      block(g, -21 + i * 19, -32, 4, 20, PARTY_COLORS[i], 1)
      dot(g, -19 + i * 19, -38, 3.4, FX.gold, 1.7)
    }
    block(g, -36, -12, 72, 48, FX.crust, 6)
    block(g, -36, 10, 72, 7, FX.pink)
    block(g, -38, -14, 76, 15, FX.cream, 7)
    for (let i = 0; i < 5; i++) dot(g, -28 + i * 14, 2 + (i % 2) * 4, 6, FX.cream)
    block(g, -44, 36, 88, 6, FX.white, 3)
  },
  'hot-cocoa': (g) => {
    g.strokeStyle = FX.rose
    g.lineWidth = 8
    g.beginPath()
    g.arc(30, 10, 14, -1.4, 1.4)
    g.stroke()
    block(g, -30, -18, 60, 58, FX.rose, 10)
    dot(g, 0, -18, 30, FX.white, 0.28)
    dot(g, 0, -17, 26, FX.wood, 0.26)
    block(g, -14, -26, 12, 9, FX.white, 3)
    block(g, 3, -24, 12, 9, FX.label, 3)
    heart(g, 0, 14, 9, FX.white)
  },
  boba: (g) => {
    line(g, FX.violet, 7, [
      [2, -16],
      [12, -50],
    ])
    shape(g, FX.creamShade, [
      [-25, -18],
      [25, -18],
      [18, 46],
      [-18, 46],
    ])
    for (let i = 0; i < 9; i++) dot(g, -12 + (i % 4) * 8, 40 - Math.floor(i / 4) * 8, 4, FX.soot)
    block(g, -29, -23, 58, 8, FX.pink, 4)
    heart(g, 0, 6, 7, FX.rose)
  },
  watermelon: (g) => {
    wedge(g, 0, -16, 46, 0, Math.PI, FX.leaf)
    wedge(g, 0, -16, 41, 0, Math.PI, FX.cream)
    wedge(g, 0, -16, 37, 0, Math.PI, FX.tomatoPulp)
    for (const [x, y] of [
      [-20, -6],
      [-7, 6],
      [8, -5],
      [20, -7],
      [6, 12],
    ] as const)
      dot(g, x, y, 2.4, FX.ink, 1.6)
  },
  pizza: (g) => {
    shape(g, FX.seed, [
      [-34, -26],
      [34, -26],
      [0, 46],
    ])
    block(g, -40, -38, 80, 15, FX.crust, 7)
    dot(g, -14, -10, 8, FX.cherry)
    dot(g, 12, -4, 8, FX.cherry)
    dot(g, -1, 18, 7, FX.cherry)
    dot(g, 1, -14, 3.4, FX.leaf)
  },
} satisfies Record<string, Sticker>
