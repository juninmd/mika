import { FX } from '../../../lib/fx-palette'
import { block, dot, line, mirrored, ring, type Sticker, shape, wedge } from './sticker-kit'

type G = CanvasRenderingContext2D
function thermometer(g: G, liquid: string, top: number): void {
  block(g, -14, -46, 28, 68, FX.white, 14)
  dot(g, 0, 28, 20, FX.white)
  block(g, -5, top, 10, 36 - top, liquid, 5)
  dot(g, 0, 28, 13, liquid)
  for (const y of [-34, -22, -10, 2]) block(g, 7, y, 7, 3, FX.steelDeep)
}

/** Weather, for avatars that are a flat picture. */
export const WEATHER_STICKERS = {
  'feel-cold': (g) => {
    thermometer(g, FX.water, 8)
    block(g, -20, -48, 40, 12, FX.snow, 6)
    for (const [x, tip] of [
      [-14, -20],
      [-4, -26],
      [6, -16],
      [14, -24],
    ]) {
      shape(g, FX.waterLight, [
        [x - 4, -38],
        [x + 4, -38],
        [x, tip],
      ])
    }
  },
  'feel-hot': (g) => {
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2
      line(g, FX.orange, 6, [
        [Math.cos(angle) * 32, Math.sin(angle) * 32],
        [Math.cos(angle) * 44, Math.sin(angle) * 44],
      ])
    }
    dot(g, 0, 0, 30, FX.lemon)
    mirrored((side) => wedge(g, side * 11, -8, 10, 0, Math.PI, FX.ink))
    line(g, FX.ink, 4, [
      [-20, -8],
      [20, -8],
    ])
    line(g, FX.wood, 3.5, [
      [-10, 11],
      [0, 16],
      [10, 11],
    ])
  },
  gale: (g) => {
    line(g, FX.steel, 4, [
      [0, 0],
      [0, 36],
    ])
    line(g, FX.wood, 6, [
      [0, 34],
      [1, 42],
      [8, 44],
      [12, 38],
    ])
    // Blown inside out: the cloth is a bowl, the ribs meet at the bottom.
    const rim = [-46, -28, -10, 10, 28, 46]
    rim.slice(1).forEach((x, i) => {
      shape(g, i % 2 ? FX.white : FX.rose, [
        [0, 2],
        [rim[i], -30 - (i % 4 ? 0 : 6)],
        [(rim[i] + x) / 2, -24],
        [x, -30],
      ])
    })
    for (const [y, from, to] of [
      [10, 8, 44],
      [22, -40, -8],
      [34, 10, 36],
    ]) {
      line(g, FX.waterLight, 4, [
        [from, y],
        [to, y - 3],
      ])
    }
    dot(g, -30, 6, 7, FX.leaf, 0.5, 0.6)
    dot(g, 32, 22, 6, FX.orange, 0.5, -0.5)
  },
  'snow-day': (g) => {
    dot(g, 0, 26, 24, FX.snowShade, 0.9)
    dot(g, 0, 24, 23, FX.white, 0.9)
    dot(g, 0, -8, 17, FX.white)
    block(g, -15, 3, 30, 7, FX.rose, 3)
    mirrored((side) => {
      dot(g, side * 6, -11, 2.4, FX.ink)
      line(g, FX.wood, 3, [
        [side * 20, 18],
        [side * 38, 4],
      ])
    })
    shape(g, FX.orange, [
      [0, -7],
      [0, -2],
      [18, -3],
    ])
    block(g, -19, -27, 38, 5, FX.ink, 2)
    block(g, -12, -46, 24, 20, FX.ink, 2)
    block(g, -12, -32, 24, 5, FX.rose)
    ring(g, 0, 26, 2.5, 2, FX.ink)
  },
} satisfies Record<string, Sticker>
