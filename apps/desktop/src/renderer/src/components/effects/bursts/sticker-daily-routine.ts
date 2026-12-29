import { FX } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, type Sticker, shape, wedge } from './sticker-kit'

type G = CanvasRenderingContext2D
const zed = (g: G, x: number, y: number, size: number, color: string): void =>
  line(g, color, size * 0.3, [
    [x, y],
    [x + size, y],
    [x, y + size],
    [x + size, y + size],
  ])

/** From waking up to the last trip to the fridge, for avatars that are a flat picture. */
export const ROUTINE_STICKERS = {
  'wake-up': (g) => {
    for (let i = 0; i < 7; i++) {
      const angle = Math.PI + (i / 6) * Math.PI
      line(g, FX.orange, 5, [
        [Math.cos(angle) * 32, 14 + Math.sin(angle) * 32],
        [Math.cos(angle) * 44, 14 + Math.sin(angle) * 44],
      ])
    }
    wedge(g, 0, 14, 27, Math.PI, Math.PI * 2, FX.lemon)
    block(g, -46, 14, 92, 7, FX.wood, 3)
    block(g, -40, 21, 80, 20, FX.violet, 5)
    for (const x of [-26, 0, 26]) dot(g, x, 31, 3.5, FX.lemon)
  },
  nap: (g) => {
    block(g, -30, -30, 60, 56, FX.mint, 16)
    mirrored((side) => block(g, side * 33 - 9, -4, 18, 38, FX.mint, 8))
    block(g, -24, 8, 48, 14, FX.cream, 5)
    block(g, -24, 20, 48, 14, FX.rose, 3)
    mirrored((side) => block(g, side * 26 - 3, 33, 6, 10, FX.wood))
    zed(g, 12, -46, 14, FX.waterLight)
    zed(g, 32, -34, 9, FX.waterLight)
  },
  bedtime: (g) => {
    g.fillStyle = FX.lemon
    g.beginPath()
    g.arc(-8, 0, 36, Math.PI * 0.32, Math.PI * 1.68)
    g.arc(8, 0, 31, Math.PI * 1.55, Math.PI * 0.45, true)
    g.fill()
    zed(g, 8, -16, 18, FX.waterLight)
    zed(g, 30, -34, 11, FX.waterLight)
    dot(g, 34, 18, 4, FX.gold)
    dot(g, 18, 34, 3, FX.gold)
  },
  'water-glass': (g) => {
    shape(g, FX.waterLight, [
      [-26, -42],
      [26, -42],
      [19, 42],
      [-19, 42],
    ])
    shape(g, FX.water, [
      [-23, -18],
      [23, -18],
      [18, 38],
      [-18, 38],
    ])
    dot(g, 0, -18, 23, FX.sky, 0.2)
    line(g, FX.white, 4, [
      [-14, -8],
      [-10, 26],
    ])
  },
  study: (g) => {
    mirrored((side) => {
      block(g, side > 0 ? 1 : -43, -22, 42, 54, FX.waterDeep, 4)
      block(g, side > 0 ? 2 : -40, -26, 38, 54, FX.white, 3)
      for (const y of [-14, -4, 6, 16]) block(g, side > 0 ? 8 : -34, y, 26, 3, FX.sky)
    })
    line(g, FX.gold, 8, [
      [16, 14],
      [40, -34],
    ])
    shape(g, FX.dough, [
      [12, 12],
      [20, 16],
      [12, 24],
    ])
    dot(g, 41, -37, 5, FX.pink)
  },
  'open-fridge': (g) => {
    block(g, -34, -46, 50, 90, FX.mint, 7)
    block(g, -29, -41, 40, 80, FX.flameCore, 3)
    for (const y of [-16, 10]) block(g, -29, y, 40, 3, FX.waterLight)
    block(g, -24, -29, 18, 12, FX.pink, 3)
    dot(g, -15, -31, 3, FX.cherry)
    block(g, -2, -34, 9, 18, FX.white, 2)
    dot(g, -18, 2, 7, FX.leaf)
    dot(g, 0, 3, 6, FX.orange)
    block(g, -26, 20, 34, 16, FX.sky, 3)
    shape(g, FX.mint, [
      [16, -46],
      [38, -38],
      [38, 50],
      [16, 44],
    ])
    heart(g, 27, -16, 5)
  },
} satisfies Record<string, Sticker>
