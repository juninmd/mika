import { FX } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, type Sticker, shape } from './sticker-kit'

/** At home, for avatars that are a flat picture. */
export const COSY_STICKERS = {
  'tummy-ache': (g) => {
    block(g, -26, -28, 52, 48, FX.white)
    dot(g, 0, 20, 26, FX.white, 0.4)
    dot(g, 0, -28, 26, FX.creamShade, 0.4)
    dot(g, 0, -28, 9, FX.wood, 0.4)
    block(g, 14, -14, 18, 54, FX.cream, 2)
    for (const y of [4, 22]) {
      line(g, FX.creamShade, 2, [
        [15, y],
        [31, y],
      ])
    }
    shape(g, FX.violet, [
      [-44, -26],
      [-32, -10],
      [-38, -8],
      [-30, 10],
      [-46, -8],
      [-40, -11],
    ])
  },
  sneeze: (g) => {
    shape(g, FX.white, [
      [-20, 2],
      [-26, -30],
      [-6, -20],
      [4, -46],
      [14, -22],
      [28, -28],
      [20, 2],
    ])
    block(g, -40, 0, 80, 40, FX.sky, 6)
    dot(g, 0, 4, 24, FX.waterDeep, 0.22)
    heart(g, 0, 24, 8, FX.white)
  },
  'drink-water': (g) => {
    block(g, -8, -46, 16, 12, FX.rose, 3)
    shape(g, FX.waterLight, [
      [-8, -34],
      [8, -34],
      [20, -20],
      [20, 44],
      [-20, 44],
      [-20, -20],
    ])
    block(g, -20, -4, 40, 48, FX.water, 5)
    block(g, -20, 8, 40, 14, FX.pink)
  },
  dumbbells: (g) => {
    line(g, FX.steel, 9, [
      [-30, 0],
      [30, 0],
    ])
    mirrored((side) => {
      block(g, side * 25 - 7, -27, 14, 54, FX.rose, 5)
      block(g, side * 39 - 5, -18, 10, 36, FX.pink, 4)
    })
  },
  'jump-rope': (g) => {
    g.strokeStyle = FX.lemon
    g.lineWidth = 5
    g.beginPath()
    g.ellipse(0, -6, 30, 44, 0, 0, Math.PI)
    g.stroke()
    mirrored((side) => {
      line(g, FX.rose, 10, [
        [side * 30, -10],
        [side * 34, -38],
      ])
      dot(g, side * 34, -40, 7, FX.white)
    })
  },
  painting: (g) => {
    dot(g, -4, 6, 40, FX.dough, 0.8)
    dot(g, 14, 18, 8, FX.wood)
    for (const [x, y, color] of [
      [-28, 8, FX.rose],
      [-20, -10, FX.lemon],
      [0, -16, FX.mint],
      [20, -8, FX.water],
      [-14, 24, FX.violet],
    ] as const) {
      dot(g, x, y, 7.5, color)
    }
    line(g, FX.wood, 5, [
      [44, -46],
      [14, -4],
    ])
    dot(g, 12, -1, 6, FX.rose)
  },
  'pet-cat': (g) => {
    mirrored((side) => {
      shape(g, side > 0 ? FX.orange : FX.cream, [
        [side * 8, -22],
        [side * 34, -42],
        [side * 36, -6],
      ])
      shape(g, FX.pink, [
        [side * 18, -22],
        [side * 30, -33],
        [side * 31, -14],
      ])
    })
    dot(g, 0, 8, 38, FX.cream, 0.86)
    dot(g, 18, -10, 17, FX.orange, 0.8)
    mirrored((side) => {
      line(g, FX.ink, 3.5, [
        [side * 21, 7],
        [side * 15, 2],
        [side * 9, 7],
      ])
      dot(g, side * 24, 18, 6, FX.label, 0.6)
      line(g, FX.steelDeep, 2, [
        [side * 26, 13],
        [side * 46, 9],
      ])
    })
    dot(g, 0, 13, 4, FX.pink, 0.8)
    line(g, FX.ink, 3, [
      [-7, 20],
      [-3, 23],
      [0, 19],
      [3, 23],
      [7, 20],
    ])
  },
  knitting: (g) => {
    for (const side of [1, -1]) {
      line(g, FX.gold, 5, [
        [side * 36, -42],
        [side * -20, 34],
      ])
      dot(g, side * 36, -42, 6, FX.rose)
    }
    dot(g, 0, 14, 31, FX.rose)
    for (const [from, to] of [
      [-24, -8],
      [-12, 6],
      [2, 20],
    ]) {
      line(g, FX.pink, 4, [
        [from, 32],
        [(from + to) / 2 - 6, 12],
        [to, -8],
      ])
    }
  },
} satisfies Record<string, Sticker>
