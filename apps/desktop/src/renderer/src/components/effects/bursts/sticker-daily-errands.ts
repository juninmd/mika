import { FX } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, ring, type Sticker, shape } from './sticker-kit'

const wheels = (g: CanvasRenderingContext2D, y: number, ...at: number[]): void => {
  for (const x of at) {
    dot(g, x, y, 10, FX.ink)
    dot(g, x, y, 5, FX.steel)
  }
}

/** Out and about, for avatars that are a flat picture. */
export const ERRAND_STICKERS = {
  'order-delivery': (g) => {
    block(g, -30, -22, 60, 64, FX.dough, 5)
    block(g, -30, -22, 60, 11, FX.crust, 4)
    mirrored((side) => {
      dot(g, side * 11, 6, 4, FX.ink)
      dot(g, side * 21, 13, 4.5, FX.pink)
    })
    line(g, FX.ink, 3.5, [
      [-9, 15],
      [-4, 20],
      [4, 20],
      [9, 15],
    ])
    for (const x of [0, 9]) {
      line(g, FX.wood, 3, [
        [x, -22],
        [x + 11, -46],
      ])
    }
    dot(g, -13, -26, 10, FX.leaf)
  },
  'hail-taxi': (g) => {
    block(g, -13, -36, 26, 11, FX.ink, 3)
    shape(g, FX.gold, [
      [-26, -24],
      [16, -24],
      [30, -2],
      [46, 4],
      [46, 26],
      [-46, 26],
      [-46, 0],
      [-36, -2],
    ])
    shape(g, FX.waterLight, [
      [-22, -18],
      [12, -18],
      [22, -2],
      [-30, -2],
    ])
    for (let i = 0; i < 8; i++) block(g, -40 + i * 10, 6 + (i % 2) * 5, 10, 5, i % 2 ? FX.white : FX.ink)
    wheels(g, 28, -24, 26)
  },
  'drive-car': (g) => {
    ring(g, 0, 0, 36, 9, FX.ink)
    line(g, FX.steelDeep, 8, [
      [-34, 0],
      [34, 0],
    ])
    line(g, FX.steelDeep, 8, [
      [0, 0],
      [0, 34],
    ])
    dot(g, 0, 0, 13, FX.rose)
    heart(g, 0, 0, 6, FX.white)
  },
  'bus-ride': (g) => {
    block(g, -46, -32, 92, 60, FX.water, 10)
    for (const x of [-38, -14, 10]) block(g, x, -23, 20, 20, FX.waterLight, 3)
    block(g, 34, -23, 12, 28, FX.waterLight, 3)
    block(g, -46, 6, 92, 7, FX.white)
    wheels(g, 30, -26, 26)
  },
  'shopping-bags': (g) => {
    for (const [x, y, color, trim] of [
      [-42, -8, FX.mint, FX.white],
      [-6, -16, FX.rose, FX.lemon],
    ] as const) {
      line(g, trim, 4, [
        [x + 12, y],
        [x + 14, y - 18],
        [x + 32, y - 18],
        [x + 34, y],
      ])
      block(g, x, y, 46, 54, color, 4)
      heart(g, x + 23, y + 26, 9, trim)
    }
  },
  selfie: (g) => {
    block(g, -24, -44, 48, 88, FX.pink, 9)
    block(g, -19, -36, 38, 72, FX.waterLight, 4)
    dot(g, 0, 26, 18, FX.violet, 0.8)
    dot(g, 0, 0, 14, FX.cream)
    mirrored((side) => dot(g, side * 5, -1, 2.2, FX.ink))
    heart(g, 11, -24, 5)
    for (const [dx, dy] of [
      [34, -34],
      [42, -20],
      [36, -46],
    ]) {
      dot(g, dx, dy, 3.4, FX.lemon)
    }
  },
  'phone-call': (g) => {
    line(g, FX.rose, 15, [
      [-26, -24],
      [-22, 4],
      [0, 26],
      [28, 28],
    ])
    dot(g, -24, -24, 13, FX.rose)
    dot(g, 26, 26, 13, FX.rose)
    for (const r of [14, 26, 38]) {
      g.strokeStyle = FX.mint
      g.lineWidth = 5
      g.beginPath()
      g.arc(-2, 0, r, -Math.PI / 2, 0)
      g.stroke()
    }
  },
  'fighter-jet': (g) => {
    shape(g, FX.steel, [
      [0, -46],
      [9, -18],
      [9, 34],
      [-9, 34],
      [-9, -18],
    ])
    mirrored((side) => {
      shape(g, FX.steelDeep, [
        [side * 7, -10],
        [side * 46, 20],
        [side * 46, 28],
        [side * 7, 18],
      ])
      shape(g, FX.steelDeep, [
        [side * 6, 22],
        [side * 22, 36],
        [side * 6, 36],
      ])
      dot(g, side * 28, 17, 4.5, FX.rose)
    })
    dot(g, 0, -14, 5, FX.sky, 2)
    shape(g, FX.orange, [
      [-7, 36],
      [7, 36],
      [0, 49],
    ])
  },
} satisfies Record<string, Sticker>
