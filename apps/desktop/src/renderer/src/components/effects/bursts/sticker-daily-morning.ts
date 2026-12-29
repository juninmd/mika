import { FX } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, ring, type Sticker, shape } from './sticker-kit'

/** Getting ready, for avatars that are a flat picture. */
export const MORNING_STICKERS = {
  'alarm-clock': (g) => {
    mirrored((side) => {
      dot(g, side * 22, -32, 13, FX.gold, 0.8, side * 0.6)
      line(g, FX.steelDeep, 6, [
        [side * 18, 30],
        [side * 26, 42],
      ])
    })
    dot(g, 0, 4, 34, FX.rose)
    dot(g, 0, 4, 26, FX.white)
    line(g, FX.ink, 4, [
      [0, -12],
      [0, 4],
      [11, 10],
    ])
  },
  shower: (g) => {
    line(g, FX.steelDeep, 6, [
      [34, 44],
      [34, -38],
      [4, -38],
      [4, -28],
    ])
    dot(g, 4, -18, 26, FX.steel, 0.42)
    dot(g, 4, -14, 24, FX.steelDeep, 0.3)
    for (const [x, y] of [
      [-14, 4],
      [4, 8],
      [20, 4],
      [-20, 24],
      [-4, 28],
      [14, 24],
      [-12, 44],
      [6, 46],
    ]) {
      dot(g, x, y, 3.4, FX.sky, 1.9)
    }
  },
  'brush-teeth': (g) => {
    line(g, FX.pink, 9, [
      [-34, 36],
      [28, -26],
    ])
    shape(g, FX.white, [
      [8, -22],
      [28, -42],
      [40, -30],
      [20, -10],
    ])
    for (const [x, y, r] of [
      [18, -40, 9],
      [32, -46, 7],
      [6, -34, 6],
    ]) {
      dot(g, x, y, r, FX.waterLight)
    }
  },
  'comb-hair': (g) => {
    block(g, -42, -20, 84, 17, FX.rose, 8)
    for (let x = -36; x <= 36; x += 9) block(g, x - 2, -6, 4.5, 30, FX.rose, 2)
    heart(g, 26, -34, 8, FX.pink)
  },
  'hair-dryer': (g) => {
    shape(g, FX.violetDeep, [
      [2, 8],
      [20, 8],
      [14, 46],
      [-2, 46],
    ])
    dot(g, 12, -8, 24, FX.violet)
    shape(g, FX.violet, [
      [10, -26],
      [-20, -20],
      [-20, 4],
      [10, 12],
    ])
    dot(g, 14, -8, 9, FX.label)
    for (const y of [-20, -8, 4]) {
      line(g, FX.sky, 4, [
        [-28, y],
        [-46, y * 1.4 + 2],
      ])
    }
  },
  lipstick: (g) => {
    block(g, -17, 8, 34, 38, FX.ink, 4)
    block(g, -13, -10, 26, 20, FX.gold, 3)
    shape(g, FX.lipstick, [
      [-9, -10],
      [-9, -32],
      [9, -46],
      [9, -10],
    ])
    heart(g, 32, -26, 9)
  },
  perfume: (g) => {
    block(g, -26, -6, 52, 50, FX.pink, 12)
    block(g, -19, 8, 38, 30, FX.label, 8)
    block(g, -8, -18, 16, 14, FX.gold, 2)
    dot(g, 0, -28, 11, FX.violet)
    for (const [x, y, r] of [
      [-24, -30, 4],
      [-34, -22, 5],
      [-36, -38, 6],
      [-46, -30, 4],
    ]) {
      dot(g, x, y, r, FX.waterLight)
    }
  },
  toaster: (g) => {
    mirrored((side) => {
      block(g, side * 15 - 12, -40, 24, 34, FX.crust, 7)
      block(g, side * 15 - 8, -36, 16, 28, FX.dough, 5)
    })
    block(g, -40, -10, 80, 48, FX.mint, 14)
    block(g, 40, 4, 8, 14, FX.ink, 3)
    ring(g, -18, 16, 7, 4, FX.white)
    block(g, -34, 38, 68, 6, FX.ink, 3)
  },
} satisfies Record<string, Sticker>
