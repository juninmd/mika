/** Under the open sky. */
import {
  type Brush,
  backdrop,
  between,
  bokeh,
  disc,
  drift,
  PHOTO_HEIGHT as H,
  halo,
  type Layer,
  line,
  pick,
  rect,
  ridge,
  type SelfieScene,
  scatter,
  shape,
  stars,
  through,
  vertical,
  PHOTO_WIDTH as W,
} from './scene-kit'

function palm(ctx: Brush, x: number, y: number, size: number, lean: number): void {
  line(ctx, '#3b2140', size * 0.09, [
    [x, H],
    [x + lean * 0.5, y + size * 0.9],
    [x + lean, y],
  ])
  ctx.strokeStyle = '#3b2140'
  ctx.lineWidth = size * 0.1
  for (const [dx, dy] of [
    [-1, 0.25],
    [-0.8, -0.35],
    [-0.2, -0.62],
    [0.5, -0.5],
    [1, -0.05],
    [0.8, 0.45],
  ] as const) {
    ctx.beginPath()
    ctx.moveTo(x + lean, y)
    ctx.quadraticCurveTo(x + lean + dx * size * 0.5, y + (dy - 0.45) * size, x + lean + dx * size, y + dy * size)
    ctx.stroke()
  }
}

function beach({ ctx }: Layer): void {
  backdrop(
    ctx,
    [
      [0, '#4f58b8'],
      [0.35, '#c66bb0'],
      [0.7, '#ff9a76'],
      [1, '#ffd892'],
    ],
    0,
    700,
  )
  halo(ctx, '#ffe9a8', 270, 610, 420, 0.9)
  disc(ctx, '#fff3c8', 270, 610, 74)
  for (const [x, y, w] of [
    [620, 220, 260],
    [90, 160, 220],
    [500, 330, 190],
  ] as const)
    through(ctx, 0.5, 'source-over', () => rect(ctx, '#ffc7c9', x, y, w, 22, 11))
  backdrop(
    ctx,
    [
      [0, '#ff9f86'],
      [0.4, '#8c6bc0'],
      [1, '#4a5fb5'],
    ],
    700,
    960,
  )
  for (let i = 0; i < 9; i++)
    through(ctx, 0.75, 'source-over', () => rect(ctx, '#ffe9b0', 270 - 26 - i * 9, 712 + i * 25, 52 + i * 18, 8, 4))
  rect(ctx, '#fff4e4', 0, 946, W, 18, 9)
  backdrop(
    ctx,
    [
      [0, '#eec196'],
      [1, '#c9906f'],
    ],
    958,
    H,
  )
  palm(ctx, 850, 250, 250, -60)
  palm(ctx, 930, 430, 200, -40)
}

function blossom(layer: Layer, x: number, y: number, size: number): void {
  scatter(layer, 60, { x: [x - size, x + size], y: [y - size * 0.55, y + size * 0.55] }, (px, py, random) =>
    disc(layer.ctx, pick(random, ['#ffc4dc', '#ffafd0', '#ffdcea', '#f893bf']), px, py, between(random, 24, 58)),
  )
}

function cherryPark(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#8fd0ff'],
    [0.6, '#dff3ff'],
    [1, '#ffe9f1'],
  ])
  ridge(layer, '#b9dcae', 760, 26, 110)
  ridge(layer, '#96c98a', 850, 18, 130)
  shape(ctx, '#f3dfc4', [
    [410, 850],
    [500, 850],
    [760, H],
    [160, H],
  ])
  for (const [x, lean] of [
    [90, 80],
    [820, -90],
  ] as const)
    line(ctx, '#6b4636', 54, [
      [x, H],
      [x + lean * 0.3, 700],
      [x + lean, 380],
    ])
  blossom(layer, 130, 260, 330)
  blossom(layer, 800, 230, 330)
  blossom(layer, 460, 60, 260)
}

function petal(ctx: Brush, size: number): void {
  ctx.fillStyle = '#ffb3d1'
  ctx.beginPath()
  ctx.moveTo(0, -size / 2)
  ctx.quadraticCurveTo(size * 0.55, 0, 0, size / 2)
  ctx.quadraticCurveTo(-size * 0.55, 0, 0, -size / 2)
  ctx.fill()
}

function snowMountain(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#5b8fd6'],
    [0.6, '#cfe6fb'],
    [1, '#ffffff'],
  ])
  for (const [x, y, w, shade] of [
    [180, 300, 420, '#8fb0dd'],
    [720, 220, 480, '#7a9fd2'],
    [440, 420, 380, '#a4c1e6'],
  ] as const) {
    shape(ctx, shade, [
      [x - w, H],
      [x, y],
      [x + w, H],
    ])
    shape(ctx, '#ffffff', [
      [x, y],
      [x + w * 0.2, y + 180],
      [x + w * 0.07, y + 150],
      [x - w * 0.03, y + 205],
      [x - w * 0.2, y + 176],
    ])
  }
  ridge(layer, '#eaf4ff', 830, 26, 150)
  for (const x of [40, 130, 760, 850]) {
    for (const [dy, half] of [
      [0, 46],
      [54, 66],
      [116, 88],
    ] as const)
      shape(ctx, '#3f6f72', [
        [x, 610 + dy],
        [x + half, 730 + dy],
        [x - half, 730 + dy],
      ])
    through(ctx, 0.85, 'source-over', () =>
      shape(ctx, '#ffffff', [
        [x, 606],
        [x + 24, 670],
        [x - 24, 670],
      ]),
    )
  }
}

function campfire(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#0b1436'],
    [0.6, '#27386e'],
    [1, '#2b2748'],
  ])
  stars(layer, 170, 720)
  ridge(layer, '#16224a', 640, 50, 70)
  ridge(layer, '#0f1836', 740, 60, 44)
  rect(ctx, '#1d1a30', 0, 900, W, H - 900)
  shape(ctx, '#e8893f', [
    [560, 910],
    [730, 600],
    [900, 910],
  ])
  shape(ctx, '#ffd79a', [
    [676, 910],
    [730, 680],
    [784, 910],
  ])
  halo(ctx, '#ffb45e', 730, 820, 300, 0.6)
  halo(ctx, '#ff8a3a', 130, 900, 460, 0.95)
  shape(ctx, '#ff9a3a', [
    [70, 960],
    [96, 830],
    [130, 760],
    [166, 840],
    [194, 960],
  ])
  shape(ctx, '#ffe89a', [
    [100, 960],
    [132, 840],
    [164, 960],
  ])
}

function space(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#0a0726'],
    [0.5, '#2a1560'],
    [1, '#0c0a2e'],
  ])
  halo(ctx, '#b04fff', 200, 360, 520, 0.45)
  halo(ctx, '#3f8cff', 720, 760, 560, 0.45)
  halo(ctx, '#ff5fae', 520, 200, 380, 0.3)
  stars(layer, 320, H)
  const planet = vertical(
    ctx,
    [
      [0, '#ffd6a0'],
      [0.5, '#ff8f8a'],
      [1, '#8a4fb0'],
    ],
    130,
    430,
  )
  disc(ctx, planet, 730, 280, 140)
  ctx.save()
  ctx.translate(730, 280)
  ctx.rotate(-0.35)
  ctx.strokeStyle = '#ffe9c4'
  ctx.lineWidth = 18
  ctx.beginPath()
  ctx.ellipse(0, 0, 240, 50, 0, -0.25, Math.PI + 0.25)
  ctx.stroke()
  ctx.restore()
  disc(ctx, '#cfd6ea', 110, 760, 62)
  disc(ctx, '#b3bcd6', 92, 744, 14)
  disc(ctx, '#b3bcd6', 130, 782, 18)
}

const SNOWFLAKE = (ctx: Brush, size: number) =>
  through(ctx, 0.85, 'source-over', () => disc(ctx, '#ffffff', 0, 0, size))

export const OUTDOORS = {
  beach: { paint: beach, blur: 6, light: { air: '#ffe6d8', key: '#ffc27a', side: -1, rim: '#ffdca0' } },
  'cherry-park': {
    paint: cherryPark,
    blur: 8,
    front: (layer) => drift(layer, 34, [18, 42], petal),
    light: { air: '#fff6fa', key: '#fff1d6', side: 1, rim: '#ffd0e4' },
  },
  'snow-mountain': {
    paint: snowMountain,
    blur: 6,
    front: (layer) => drift(layer, 70, [4, 13], SNOWFLAKE),
    light: { air: '#e9f3ff', key: '#fff6e0', side: 1, rim: '#ffffff' },
  },
  campfire: {
    paint: campfire,
    blur: 6,
    lights: (layer) => bokeh(layer, ['#ffb45e', '#ffdf9a'], 18, { x: [0, 420], y: [520, 960] }, [4, 14]),
    light: { air: '#c9c8ee', key: '#ff9d4f', side: -1, rim: '#ffb870' },
  },
  space: { paint: space, blur: 2, light: { air: '#d6ccff', key: '#ff9fd8', side: -1, rim: '#7fb8ff' } },
} satisfies Record<string, SelfieScene>
