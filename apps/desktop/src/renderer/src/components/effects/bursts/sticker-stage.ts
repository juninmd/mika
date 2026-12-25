import { FX } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, ring, type Sticker, shape, wedge } from './sticker-kit'

export const STAGE_STICKERS = {
  photo: (g) => {
    block(g, -16, -34, 32, 16, FX.white, 4)
    block(g, -44, -24, 88, 60, FX.pink, 10)
    block(g, -44, -8, 88, 14, FX.white)
    dot(g, 0, 6, 23, FX.ink)
    dot(g, 0, 6, 16, FX.waterDeep)
    dot(g, -6, 0, 5, FX.waterLight)
    dot(g, 33, -15, 4, FX.flameCore)
  },
  'light-sword': (g) => {
    g.rotate(0.7)
    for (const [width, color] of [
      [15, FX.rose],
      [9, FX.pink],
      [4, FX.white],
    ] as const)
      line(g, color, width, [
        [0, 12],
        [0, -46],
      ])
    block(g, -5, 18, 10, 30, FX.steel, 3)
    block(g, -8, 16, 16, 6, FX.ink, 2)
  },
  maracas: (g) => {
    mirrored((side) => {
      line(g, FX.wood, 6, [
        [side * 8, 44],
        [side * 21, 2],
      ])
      dot(g, side * 27, -18, 17, side > 0 ? FX.violet : FX.rose, 1.3, side * 0.3)
      line(g, FX.white, 4, [
        [side * 13, -20],
        [side * 41, -12],
      ])
    })
  },
  'folding-fan': (g) => {
    for (let i = 0; i < 9; i++) {
      const from = -Math.PI + 0.25 + i * 0.293
      wedge(g, 0, 32, 66, from, from + 0.3, i % 2 ? FX.label : FX.rose)
      wedge(g, 0, 32, 30, from, from + 0.3, i % 2 ? FX.wood : FX.crust)
    }
    dot(g, 0, 32, 4, FX.gold)
  },
  'sky-lantern': (g) => {
    dot(g, 0, 0, 48, `${FX.orange}44`)
    shape(g, FX.gold, [
      [-20, -38],
      [20, -38],
      [32, -8],
      [22, 34],
      [-22, 34],
      [-32, -8],
    ])
    dot(g, 0, 18, 16, FX.flameCore)
    heart(g, 0, -10, 11)
    block(g, -23, 33, 46, 5, FX.wood, 2)
  },
  butterfly: (g) => {
    mirrored((side) => {
      dot(g, side * 22, -14, 23, FX.violet, 0.8, side * -0.6)
      dot(g, side * 17, 17, 16, FX.pink, 0.8, side * 0.6)
      dot(g, side * 24, -15, 10, FX.sky, 0.8, side * -0.6)
      line(g, FX.ink, 2, [
        [0, -20],
        [side * 9, -38],
      ])
    })
    dot(g, 0, 0, 4, FX.ink, 5)
  },
  'plush-hug': (g) => {
    mirrored((side) => {
      dot(g, side * 24, -33, 12, FX.crust)
      dot(g, side * 24, -33, 6, FX.label)
      dot(g, side * 28, 24, 11, FX.crust)
    })
    dot(g, 0, 24, 26, FX.crust, 0.9)
    dot(g, 0, -12, 32, FX.crust, 0.9)
    dot(g, 0, -3, 14, FX.cream, 0.8)
    dot(g, 0, -8, 4.5, FX.ink, 0.7)
    mirrored((side) => dot(g, side * 14, -16, 3.6, FX.ink))
    heart(g, 0, 26, 9)
  },
  'grow-flower': (g) => {
    line(g, FX.leafDeep, 5, [
      [0, 18],
      [0, -14],
    ])
    mirrored((side) => dot(g, side * 11, 6, 11, FX.leaf, 0.45, side * -0.5))
    for (let i = 0; i < 8; i++) {
      const turn = (i / 8) * Math.PI * 2
      dot(g, Math.cos(turn) * 15, -26 + Math.sin(turn) * 15, 10, i % 2 ? FX.pink : FX.label, 0.7, turn)
    }
    dot(g, 0, -26, 9, FX.gold)
    ring(g, 0, -26, 9, 1.5, FX.goldDeep)
    shape(g, FX.crust, [
      [-24, 18],
      [24, 18],
      [16, 48],
      [-16, 48],
    ])
    block(g, -28, 14, 56, 9, FX.crust, 3)
  },
} satisfies Record<string, Sticker>
