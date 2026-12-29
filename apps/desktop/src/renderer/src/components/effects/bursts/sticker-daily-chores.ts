import { FX } from '../../../lib/fx-palette'
import { block, dot, line, ring, type Sticker, shape } from './sticker-kit'

/** Around the house, for avatars that are a flat picture. */
export const CHORE_STICKERS = {
  sweep: (g) => {
    line(g, FX.water, 6, [
      [30, -46],
      [-6, 10],
    ])
    shape(g, FX.rose, [
      [-16, 2],
      [6, 16],
      [0, 26],
      [-22, 12],
    ])
    shape(g, FX.gold, [
      [-22, 12],
      [0, 26],
      [-10, 46],
      [-44, 26],
    ])
    for (const x of [16, 28, 40]) dot(g, x, 42 - (x % 5), 4, FX.crust)
  },
  vacuum: (g) => {
    line(g, FX.steelDeep, 5, [
      [16, 8],
      [22, -34],
      [-14, -30],
      [-28, 34],
    ])
    dot(g, 18, 22, 24, FX.rose)
    dot(g, 18, 22, 10, FX.white)
    block(g, -46, 32, 38, 11, FX.ink, 4)
    dot(g, 6, 44, 6, FX.ink)
    dot(g, 34, 44, 6, FX.ink)
  },
  'wash-dishes': (g) => {
    dot(g, 0, 4, 38, FX.white)
    ring(g, 0, 4, 24, 3, FX.sky)
    block(g, 8, 12, 34, 22, FX.lemon, 6)
    block(g, 8, 12, 34, 7, FX.mint, 3)
    for (const [x, y, r] of [
      [-30, -28, 9],
      [-16, -40, 6],
      [-40, -10, 5],
    ]) {
      dot(g, x, y, r, FX.waterLight)
    }
  },
  ironing: (g) => {
    shape(g, FX.rose, [
      [-42, 24],
      [-26, -8],
      [30, -8],
      [36, 24],
    ])
    line(g, FX.ink, 8, [
      [-16, -10],
      [-10, -28],
      [28, -28],
      [28, -10],
    ])
    block(g, -46, 24, 84, 9, FX.steel, 3)
    for (const x of [-30, 0, 28]) dot(g, x, 42, 6, FX.snowShade)
  },
  'hang-laundry': (g) => {
    line(g, FX.wood, 3, [
      [-48, -32],
      [48, -32],
    ])
    shape(g, FX.lemon, [
      [-24, -26],
      [24, -26],
      [44, -8],
      [32, 6],
      [24, 0],
      [24, 42],
      [-24, 42],
      [-24, 0],
      [-32, 6],
      [-44, -8],
    ])
    dot(g, 0, 8, 10, FX.rose)
    for (const x of [-18, 18]) block(g, x - 3, -40, 6, 18, FX.rose, 2)
  },
  'clean-window': (g) => {
    block(g, -40, -42, 80, 84, FX.cream, 6)
    block(g, -32, -34, 64, 68, FX.sky, 3)
    for (const x of [-16, 0]) {
      line(g, FX.white, 5, [
        [x - 8, 20],
        [x + 22, -24],
      ])
    }
    block(g, 8, 4, 32, 28, FX.lemon, 6)
  },
  pancake: (g) => {
    dot(g, -8, 14, 36, FX.ink, 0.5)
    line(g, FX.wood, 8, [
      [24, 14],
      [46, 2],
    ])
    dot(g, -8, 9, 27, FX.crust, 0.4)
    dot(g, -8, -20, 27, FX.crust, 0.42, -0.3)
    dot(g, -8, -24, 24, FX.dough, 0.36, -0.3)
    block(g, -14, -32, 13, 9, FX.lemon, 2)
  },
  'chop-veggies': (g) => {
    block(g, -44, 16, 88, 20, FX.wood, 6)
    shape(g, FX.orange, [
      [-40, 6],
      [-6, -4],
      [-6, 16],
    ])
    for (const x of [4, 16]) dot(g, x, 8, 8, FX.orange)
    shape(g, FX.steel, [
      [-8, -40],
      [36, -40],
      [36, -20],
      [0, -20],
    ])
    block(g, 34, -40, 14, 11, FX.ink, 3)
  },
} satisfies Record<string, Sticker>
