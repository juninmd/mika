import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { block, dot, heart, line, mirrored, ring, type Sticker, shape, wedge } from './sticker-kit'

/** The dates' objects for avatars that are a flat picture. */
export const FESTIVE_STICKERS = {
  'santa-gift': (g) => {
    block(g, -36, -14, 72, 54, FX.leaf, 4)
    block(g, -41, -26, 82, 17, FX.leafDeep, 4)
    block(g, -7, -26, 14, 66, FX.gold)
    mirrored((side) => ring(g, side * 13, -35, 9, 5, FX.gold))
  },
  'christmas-tree': (g) => {
    block(g, -6, 32, 12, 16, FX.wood)
    for (const [y, half] of [
      [36, 38],
      [12, 30],
      [-10, 21],
    ] as const) {
      shape(g, y === 12 ? FX.leaf : FX.leafDeep, [
        [-half, y],
        [half, y],
        [0, y - 38],
      ])
    }
    for (const [i, [x, y]] of [
      [-20, 30],
      [4, 26],
      [22, 31],
      [-10, 6],
      [13, 8],
      [0, -16],
    ].entries()) {
      dot(g, x, y, 4.5, PARTY_COLORS[i])
    }
    dot(g, 0, -48, 7, FX.gold)
  },
  fireworks: (g) => {
    line(g, FX.wood, 4, [
      [9, -8],
      [9, 48],
    ])
    block(g, -11, -26, 20, 44, FX.white, 3)
    for (const y of [-22, -8, 6]) block(g, -11, y, 20, 7, FX.rose)
    shape(g, FX.gold, [
      [-16, -26],
      [14, -26],
      [-1, -48],
    ])
    dot(g, -1, 26, 7, FX.orange, 1.6)
  },
  countdown: (g) => {
    block(g, -44, -31, 88, 62, FX.white, 8)
    block(g, -38, -25, 76, 50, FX.rose, 5)
    g.fillStyle = FX.white
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '900 34px sans-serif'
    g.fillText('3 2 1', 0, 2)
  },
  'easter-egg': (g) => {
    dot(g, 0, 4, 32, FX.pink, 1.32)
    line(g, FX.white, 6, [
      [-29, 6],
      [-18, -4],
      [-6, 8],
      [6, -4],
      [18, 8],
      [29, -2],
    ])
    for (const x of [-12, 0, 12]) dot(g, x, -20, 4, FX.lemon)
    for (const x of [-12, 0, 12]) dot(g, x, 26, 4, FX.sky)
  },
  'egg-hunt': (g) => {
    ring(g, 0, 4, 34, 6, FX.wood)
    for (const [i, x] of [-22, 0, 22].entries()) dot(g, x, 0, 13, [FX.pink, FX.sky, FX.lemon][i], 1.3)
    shape(g, FX.crust, [
      [-42, 6],
      [42, 6],
      [32, 42],
      [-32, 42],
    ])
    for (const y of [18, 30]) block(g, -36, y, 72, 3, FX.wood)
  },
  'love-letter': (g) => {
    block(g, -44, -28, 88, 58, FX.label, 5)
    shape(g, FX.pink, [
      [-44, -28],
      [44, -28],
      [0, 10],
    ])
    heart(g, 0, 4, 13)
  },
  'chocolate-box': (g) => {
    heart(g, 0, 0, 44, FX.cherry)
    heart(g, 0, 0, 37, FX.cream)
    for (const [i, [x, y]] of [
      [-17, -10],
      [17, -10],
      [0, -3],
      [-10, 12],
      [11, 12],
    ].entries()) {
      dot(g, x, y, 8, i % 2 ? FX.wood : FX.soot)
      dot(g, x, y - 2, 3, i % 2 ? FX.label : FX.cream)
    }
  },
  carnival: (g) => {
    const colors = [FX.violet, FX.mint, FX.lemon, FX.orange, FX.rose, FX.orange, FX.lemon, FX.mint, FX.violet]
    colors.forEach((color, i) => {
      g.save()
      g.translate(0, 34)
      g.rotate((i - 4) * 0.33)
      dot(g, 0, -46, 11, color, 3)
      dot(g, 0, -66, 4, FX.white, 1.4)
      g.restore()
    })
    dot(g, 0, 34, 11, FX.gold)
    dot(g, 0, 34, 6, FX.rose)
  },
  tambourine: (g) => {
    dot(g, 0, 0, 43, FX.wood)
    dot(g, 0, 0, 37, FX.cream)
    dot(g, 0, 0, 29, FX.leaf)
    dot(g, 0, 0, 22, FX.lemon)
    dot(g, 0, 0, 14, FX.waterDeep)
    for (let i = 0; i < 6; i++) dot(g, Math.cos(i * 1.05) * 41, Math.sin(i * 1.05) * 41, 6.5, FX.gold)
  },
  'fishing-game': (g) => {
    dot(g, -4, 6, 30, FX.orange, 0.62)
    shape(g, FX.orange, [
      [20, 6],
      [44, -12],
      [44, 24],
    ])
    dot(g, -20, 1, 5.5, FX.white)
    dot(g, -21, 1, 2.8, FX.ink)
    for (const x of [-4, 9]) wedge(g, x, 6, 9, -1.4, 1.4, FX.lemon)
    line(g, FX.white, 2, [
      [-34, 4],
      [-38, -48],
    ])
  },
  bonfire: (g) => {
    for (const [r, color] of [
      [27, FX.flame],
      [19, FX.orange],
      [11, FX.flameCore],
    ] as const) {
      dot(g, 0, 20 - r * 0.4, r, color)
      shape(g, color, [
        [-r * 0.9, 12 - r * 0.4],
        [r * 0.9, 12 - r * 0.4],
        [r * 0.15, 6 - r * 2.1],
      ])
    }
    line(g, FX.wood, 9, [
      [-34, 40],
      [34, 28],
    ])
    line(g, FX.crust, 9, [
      [-34, 28],
      [34, 40],
    ])
  },
  pumpkin: (g) => {
    block(g, -4, -42, 9, 18, FX.leafDeep, 3)
    mirrored((side) => dot(g, side * 21, 6, 22, FX.orange, 1.35))
    dot(g, 0, 6, 23, FX.orange, 1.38)
    mirrored((side) =>
      shape(g, FX.lemon, [
        [side * 8, 0],
        [side * 26, 0],
        [side * 19, -16],
      ]),
    )
    shape(g, FX.lemon, [
      [-28, 10],
      [-12, 14],
      [0, 10],
      [12, 14],
      [28, 10],
      [14, 26],
      [0, 21],
      [-14, 26],
    ])
  },
  ghost: (g) => {
    dot(g, 0, -10, 32, FX.snow)
    block(g, -32, -10, 64, 44, FX.snow)
    for (const x of [-21.5, 0, 21.5]) dot(g, x, 34, 10.8, FX.snow)
    mirrored((side) => dot(g, side * 11, -10, 5, FX.ink, 1.5))
    mirrored((side) => dot(g, side * 21, 3, 5, FX.label, 0.6))
    dot(g, 0, 8, 6, FX.roseDeep, 1.3)
  },
  d20: (g) => {
    const corners = Array.from({ length: 6 }, (_, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI) / 3
      return [Math.cos(angle) * 44, Math.sin(angle) * 44] as const
    })
    shape(g, FX.violetDeep, corners)
    shape(g, FX.violet, [
      [0, -28],
      [25, 15],
      [-25, 15],
    ])
    g.fillStyle = FX.lemon
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.font = '900 20px sans-serif'
    g.fillText('20', 0, 3)
  },
  potion: (g) => {
    block(g, -9, -38, 18, 32, FX.waterLight, 3)
    block(g, -8, -48, 16, 13, FX.crust, 3)
    dot(g, 0, 14, 32, FX.waterLight)
    dot(g, 0, 16, 26, FX.violet)
    for (const [x, y, r] of [
      [-9, 10, 4],
      [6, 20, 5],
      [9, 4, 3],
    ] as const) {
      dot(g, x, y, r, FX.label)
    }
  },
} satisfies Record<string, Sticker>
