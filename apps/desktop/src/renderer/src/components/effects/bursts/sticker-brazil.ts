import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { block, dot, line, mirrored, ring, type Sticker, shape, wedge } from './sticker-kit'

const napkin = (g: CanvasRenderingContext2D): void =>
  shape(g, FX.white, [
    [-28, 14],
    [28, 14],
    [20, 46],
    [-20, 46],
  ])

const cup = (g: CanvasRenderingContext2D, color: string, drink: string): void => {
  ring(g, 28, 12, 13, 6, color)
  block(g, -30, -10, 58, 48, color, 12)
  dot(g, -1, -8, 28, drink, 0.24)
}

const flames = (g: CanvasRenderingContext2D, y: number, size: number): void => {
  for (const [scale, color] of [
    [1, FX.flame],
    [0.66, FX.orange],
    [0.34, FX.flameCore],
  ] as const) {
    const half = 24 * size * scale
    shape(g, color, [
      [-half, y],
      [-half * 0.8, y - 34 * size * scale],
      [-half * 0.3, y - 22 * size * scale],
      [0, y - 62 * size * scale],
      [half * 0.35, y - 24 * size * scale],
      [half * 0.85, y - 38 * size * scale],
      [half, y],
    ])
  }
}

const bunting = (g: CanvasRenderingContext2D, y: number): void => {
  line(g, FX.wood, 2, [
    [-48, y],
    [48, y],
  ])
  for (const [i, x] of [-40, -24, -8, 8, 24, 40].entries()) {
    shape(g, PARTY_COLORS[i], [
      [x - 6, y],
      [x + 6, y],
      [x + 6, y + 17],
      [x, y + 11],
      [x - 6, y + 17],
    ])
  }
}

const dress = (g: CanvasRenderingContext2D, x: number, size: number): void => {
  const tier = (top: number, bottom: number, from: number, to: number, color: string) =>
    shape(g, color, [
      [x - from * size, top * size],
      [x + from * size, top * size],
      [x + to * size, bottom * size],
      [x - to * size, bottom * size],
    ])
  tier(-20, 2, 11, 21, FX.cherry)
  tier(0, 22, 20, 32, FX.waterDeep)
  tier(20, 44, 31, 43, FX.cherry)
  tier(-46, -20, 15, 11, FX.pink)
  block(g, x - 12 * size, -23 * size, 24 * size, 6 * size, FX.gold, 2)
  for (const dx of [-24, 0, 24]) dot(g, x + dx * size, 33 * size, 5 * size, FX.gold)
  for (const dx of [-12, 12]) dot(g, x + dx * size, 11 * size, 4.5 * size, FX.white)
}

/** The Brazilian emotes for avatars that are a flat picture. */
export const BRAZIL_STICKERS = {
  coxinha: (g) => {
    dot(g, 0, 10, 27, FX.crust, 1.05)
    shape(g, FX.crust, [
      [-23, -4],
      [23, -4],
      [3, -46],
      [-3, -46],
    ])
    for (const [x, y] of [
      [-10, 0],
      [8, -10],
      [12, 8],
      [-3, -22],
    ]) {
      dot(g, x, y, 2.4, FX.goldDeep)
    }
    napkin(g)
  },
  pastel: (g) => {
    block(g, -42, -26, 84, 52, FX.crust, 8)
    block(g, -34, -18, 68, 36, FX.dough, 8)
    for (const x of [-32, -16, 0, 16, 32]) {
      mirrored((side) =>
        line(g, FX.goldDeep, 2.4, [
          [x, side * 20],
          [x, side * 25],
        ]),
      )
    }
    for (const [x, y] of [
      [-16, -5],
      [6, 5],
      [20, -6],
    ]) {
      dot(g, x, y, 5, FX.crust, 0.7)
    }
  },
  'sugarcane-juice': (g) => {
    line(g, FX.white, 5, [
      [6, 20],
      [20, -46],
    ])
    shape(g, FX.waterLight, [
      [-27, -26],
      [27, -26],
      [20, 44],
      [-20, 44],
    ])
    shape(g, FX.cane, [
      [-24, -14],
      [24, -14],
      [18, 40],
      [-18, 40],
    ])
    dot(g, -21, -26, 13, FX.leaf)
    dot(g, -21, -26, 9, FX.husk)
  },
  pamonha: (g) => {
    block(g, -20, -40, 40, 60, FX.seed, 14)
    mirrored((side) =>
      shape(g, side > 0 ? FX.huskShade : FX.husk, [
        [0, 44],
        [side * 26, 32],
        [side * 40, -16],
        [side * 18, 0],
        [0, 14],
      ]),
    )
    block(g, -25, 18, 50, 6, FX.crust, 3)
  },
  brigadeiro: (g) => {
    dot(g, 0, 0, 29, FX.coffee)
    for (let i = 0; i < 18; i++) {
      const [turn, away] = [i * 2.4, 6 + (i % 4) * 6]
      const [x, y] = [Math.cos(turn) * away, Math.sin(turn) * away]
      line(g, i % 3 ? FX.soot : FX.crust, 3, [
        [x, y],
        [x + 4, y + (i % 2 ? 3 : -3)],
      ])
    }
    wedge(g, 0, 8, 35, 0.15, Math.PI - 0.15, FX.pink)
    for (const x of [-20, -7, 7, 20]) {
      line(g, FX.rose, 2, [
        [x, 18],
        [x * 0.8, 36],
      ])
    }
  },
  'cheese-bread': (g) => {
    for (const [x, y, r] of [
      [-20, 14, 23],
      [21, 16, 22],
      [2, -12, 25],
    ]) {
      dot(g, x, y, r, FX.crust, 0.86)
      dot(g, x - 2, y - 3, r * 0.82, FX.dough, 0.84)
      dot(g, x + 5, y - 6, 2.6, FX.crust)
      dot(g, x - 8, y + 2, 2, FX.crust)
    }
  },
  chimarrao: (g) => {
    line(g, FX.steel, 5, [
      [4, 0],
      [24, -46],
      [32, -46],
    ])
    dot(g, 0, 16, 29, FX.wood)
    block(g, -22, -20, 44, 26, FX.wood, 8)
    dot(g, 0, -19, 24, FX.steel, 0.36)
    dot(g, 0, -20, 20, FX.mate, 0.36)
  },
  cafezinho: (g) => {
    cup(g, FX.white, FX.coffee)
    block(g, -40, 38, 78, 7, FX.snowShade, 3)
    for (const x of [-14, 0, 14]) {
      line(g, FX.creamShade, 3.5, [
        [x, -20],
        [x + 4, -28],
        [x - 2, -36],
        [x + 2, -45],
      ])
    }
  },
  'junina-dress': (g) => dress(g, 0, 1),
  quadrilha: (g) => {
    bunting(g, -46)
    dress(g, -20, 0.62)
    block(g, 13, -22, 20, 26, FX.waterDeep, 3)
    for (const x of [18, 28])
      line(g, FX.cherry, 2, [
        [x, -22],
        [x, 4],
      ])
    block(g, 13, 4, 9, 26, FX.storm, 2)
    block(g, 24, 4, 9, 26, FX.storm, 2)
    for (const x of [-20, 23]) {
      dot(g, x, -27, 6, FX.dough)
      dot(g, x, -30, 14, FX.gold, 0.28)
      dot(g, x, -34, 7, FX.gold, 0.8)
    }
  },
  'bonfire-dance': (g) => {
    bunting(g, -46)
    flames(g, 30, 0.85)
    mirrored((side) =>
      line(g, FX.wood, 8, [
        [-30, 38 + side * 5],
        [30, 38 - side * 5],
      ]),
    )
  },
  pray: (g) => {
    ring(g, 0, -12, 27, 2, FX.goldDeep)
    for (let i = 0; i < 16; i++) {
      const turn = (i / 16) * Math.PI * 2
      dot(g, Math.cos(turn) * 27, -12 + Math.sin(turn) * 27, 3.6, FX.gold)
    }
    block(g, -3, 14, 6, 32, FX.gold, 2)
    block(g, -11, 22, 22, 6, FX.gold, 2)
  },
  'dentist-fear': (g) => {
    dot(g, -12, -8, 22, FX.white)
    dot(g, 12, -8, 22, FX.white)
    mirrored((side) =>
      shape(g, FX.white, [
        [side * 34, -4],
        [side * 20, 44],
        [side * 9, 42],
        [0, 14],
      ]),
    )
    mirrored((side) => dot(g, side * 11, -8, 4.5, FX.ink))
    dot(g, 0, 6, 6, FX.ink, 1.2)
    dot(g, 32, -30, 5, FX.water, 1.4)
  },
  football: (g) => {
    dot(g, 0, 0, 38, FX.white)
    const patch = (x: number, y: number, size: number, turn: number) =>
      shape(
        g,
        FX.ink,
        Array.from({ length: 5 }, (_, i) => {
          const angle = turn + (i / 5) * Math.PI * 2
          return [x + Math.cos(angle) * size, y + Math.sin(angle) * size] as const
        }),
      )
    patch(0, 0, 13, -Math.PI / 2)
    for (let i = 0; i < 5; i++) {
      const angle = -Math.PI / 2 + (i / 5) * Math.PI * 2
      const [x, y] = [Math.cos(angle), Math.sin(angle)]
      line(g, FX.ink, 2, [
        [x * 13, y * 13],
        [x * 26, y * 26],
      ])
      patch(x * 30, y * 30, 7.5, angle + Math.PI)
    }
    ring(g, 0, 0, 38, 2, FX.steel)
  },
  kite: (g) => {
    shape(g, FX.rose, [
      [0, -46],
      [30, -14],
      [0, 20],
    ])
    shape(g, FX.lemon, [
      [0, -46],
      [-30, -14],
      [0, 20],
    ])
    line(g, FX.wood, 2, [
      [-30, -14],
      [30, -14],
    ])
    line(g, FX.white, 2, [
      [0, 20],
      [9, 30],
      [-6, 38],
      [4, 48],
    ])
    for (const [i, [x, y]] of [
      [7, 29],
      [-4, 38],
      [3, 47],
    ].entries()) {
      dot(g, x, y, 4.5, PARTY_COLORS[i + 2], 0.7)
    }
  },
  berimbau: (g) => {
    g.strokeStyle = FX.wood
    g.lineWidth = 5
    g.lineCap = 'round'
    g.beginPath()
    g.moveTo(14, -48)
    g.quadraticCurveTo(-34, 0, 14, 48)
    g.stroke()
    line(g, FX.steel, 1.6, [
      [14, -48],
      [14, 48],
    ])
    dot(g, 2, 24, 14, FX.crust)
    dot(g, 6, 24, 8, FX.soot)
    line(g, FX.dough, 3, [
      [22, 6],
      [44, -14],
    ])
  },
} satisfies Record<string, Sticker>
