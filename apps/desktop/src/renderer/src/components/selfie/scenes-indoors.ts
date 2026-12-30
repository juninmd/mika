/** At home. */
import {
  backdrop,
  between,
  bokeh,
  disc,
  EVERYWHERE,
  PHOTO_HEIGHT as H,
  halo,
  type Layer,
  line,
  pick,
  rect,
  type SelfieScene,
  scatter,
  shape,
  through,
  PHOTO_WIDTH as W,
} from './scene-kit'

const BOOKS = ['#8c3b3b', '#c98a4b', '#3e5f7a', '#4f7a5a', '#7a4f7a', '#d9c39a', '#2f3f5f', '#a85f3f'] as const

function books({ ctx, random }: Layer, x: number, floor: number, width: number, tall: number): void {
  for (let at = x; at < x + width; ) {
    const w = between(random, 14, 30)
    const h = tall * between(random, 0.66, 0.95)
    if (random() > 0.07) rect(ctx, pick(random, BOOKS), at, floor - h, w - 2, h, 2)
    at += w
  }
}

function gamerRoom(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#1b1436'],
    [0.6, '#2c1d57'],
    [1, '#150f2b'],
  ])
  halo(ctx, '#ff4fc3', 60, 260, 520, 0.55)
  halo(ctx, '#35d6ff', 860, 420, 560, 0.5)
  line(ctx, '#ff6fd0', 12, [
    [0, 96],
    [W, 60],
  ])
  halo(ctx, '#ff6fd0', 450, 78, 420, 0.35)
  for (const [x, y] of [
    [70, 330],
    [150, 284],
    [150, 376],
    [230, 330],
  ] as const) {
    const hexagon = Array.from({ length: 6 }, (_, i) => {
      const turn = (i * Math.PI) / 3
      return [x + Math.cos(turn) * 48, y + Math.sin(turn) * 48] as const
    })
    shape(ctx, (x + y) % 100 === 0 ? '#b58bff' : '#6fe0ff', hexagon)
  }
  rect(ctx, '#0e0a1e', 560, 520, 330, 210, 14)
  const screen = ctx.createLinearGradient(575, 535, 880, 715)
  screen.addColorStop(0, '#39e0ff')
  screen.addColorStop(0.5, '#5b6cff')
  screen.addColorStop(1, '#ff62c6')
  rect(ctx, screen, 574, 534, 302, 182, 6)
  halo(ctx, '#5b8cff', 725, 625, 360, 0.5)
  rect(ctx, '#0e0a1e', 710, 730, 34, 60)
  rect(ctx, '#241943', 0, 788, W, 30)
  rect(ctx, '#120c26', 0, 818, W, H - 818)
  rect(ctx, '#0e0a1e', 30, 560, 130, 228, 12)
  for (const y of [610, 672, 734]) {
    disc(ctx, '#35d6ff', 95, y, 24)
    disc(ctx, '#1b1436', 95, y, 12)
  }
  rect(ctx, '#3a2a6b', 540, 330, 340, 14, 4)
  for (const [x, color] of [
    [590, '#ffd86b'],
    [670, '#ff7fb6'],
    [745, '#4fe0b0'],
    [825, '#ff8a2a'],
  ] as const) {
    rect(ctx, color, x - 18, 286, 36, 44, 10)
    disc(ctx, '#ffe9d6', x, 270, 22)
  }
}

function library(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#3b2418'],
    [1, '#24150e'],
  ])
  for (const x of [-30, 300, 630]) {
    for (let floor = 230; floor < H; floor += 190) {
      rect(ctx, '#2a190f', x, floor - 180, 300, 180)
      books(layer, x + 8, floor, 284, 160)
      rect(ctx, '#6b432a', x, floor, 300, 16)
    }
    rect(ctx, '#7a4e31', x - 18, 0, 26, H)
    rect(ctx, '#7a4e31', x + 292, 0, 26, H)
  }
  halo(ctx, '#ffb45e', 130, 520, 460, 0.55)
  halo(ctx, '#ffb45e', 830, 300, 420, 0.45)
}

function kitchen({ ctx }: Layer): void {
  backdrop(ctx, [
    [0, '#f7e6d0'],
    [1, '#f0d3b4'],
  ])
  for (let y = 300; y < 760; y += 58)
    for (let x = (y / 58) % 2 > 1 ? -50 : 0; x < W; x += 100) rect(ctx, '#fffaf1', x, y, 94, 52, 5)
  rect(ctx, '#7fb7a6', 0, 0, 330, 270, 10)
  rect(ctx, '#7fb7a6', 600, 0, 300, 270, 10)
  for (const x of [30, 180, 630, 770]) rect(ctx, '#8fc7b5', x, 24, 120, 214, 8)
  rect(ctx, '#fff4d8', 360, 60, 210, 330, 8)
  rect(ctx, '#a9ddf5', 374, 74, 182, 302, 4)
  rect(ctx, '#ffffff', 460, 74, 10, 302)
  halo(ctx, '#fff0c0', 465, 220, 420, 0.45)
  rect(ctx, '#b67a4a', 600, 430, 300, 18, 4)
  for (const [x, color] of [
    [640, '#ff8a5a'],
    [710, '#ffd86b'],
    [780, '#9ed07a'],
    [850, '#ff9fb5'],
  ] as const) {
    rect(ctx, color, x - 24, 366, 48, 64, 10)
    rect(ctx, '#fff7ea', x - 20, 354, 40, 16, 6)
  }
  rect(ctx, '#d9a06e', 0, 800, W, 36)
  rect(ctx, '#7fb7a6', 0, 836, W, H - 836)
  rect(ctx, '#e0503f', 90, 690, 170, 110, 22)
  rect(ctx, '#c23c30', 70, 716, 210, 14, 7)
  disc(ctx, '#3f9a3a', 800, 700, 70)
  rect(ctx, '#f3efe6', 752, 734, 96, 70, 12)
}

function rainyWindow(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#1d2b45'],
    [0.6, '#3a4d70'],
    [1, '#1a2238'],
  ])
  scatter(layer, 26, { x: [-40, W], y: [360, 640] }, (x, y, random) => {
    const w = between(random, 70, 130)
    rect(ctx, pick(random, ['#141d33', '#1b2740', '#22304d']), x, y, w, H)
    for (let row = y + 18; row < 1100; row += 34)
      for (let col = x + 12; col < x + w - 14; col += 26)
        if (random() > 0.62) rect(ctx, pick(random, ['#ffd48a', '#ffe9bd', '#8fc6ff']), col, row, 12, 16)
  })
}

function wetGlass(layer: Layer): void {
  const { ctx } = layer
  bokeh(layer, ['#ffcf80', '#ff8f6b', '#7fc4ff', '#ffe7b0'], 26, { x: [0, W], y: [380, 1080] }, [18, 52])
  scatter(layer, 150, EVERYWHERE, (x, y, random) => {
    const r = between(random, 2, 7)
    through(ctx, 0.5, 'source-over', () => disc(ctx, '#d8ecff', x, y, r, 1.25))
    if (random() > 0.75)
      through(ctx, 0.22, 'source-over', () =>
        line(ctx, '#d8ecff', r * 0.9, [
          [x, y],
          [x + between(random, -4, 4), y - between(random, 60, 190)],
        ]),
      )
  })
  rect(ctx, '#2b2f42', 0, 0, 26, H)
  rect(ctx, '#2b2f42', W - 26, 0, 26, H)
}

export const INDOORS = {
  'gamer-room': {
    paint: gamerRoom,
    blur: 8,
    light: { air: '#dcd2ff', key: '#6fc4ff', side: 1, rim: '#ff6fd0' },
  },
  library: {
    paint: library,
    blur: 8,
    lights: (layer) => bokeh(layer, ['#ffc777'], 12, { x: [0, W], y: [60, 700] }, [10, 26]),
    light: { air: '#ffe8cf', key: '#ffc988', side: -1, rim: '#ffd9a0' },
  },
  kitchen: {
    paint: kitchen,
    blur: 7,
    light: { air: '#fffaf0', key: '#fff0cc', side: 1, rim: '#ffffff' },
  },
  'rainy-window': {
    paint: rainyWindow,
    blur: 12,
    lights: wetGlass,
    light: { air: '#ccd6f0', key: '#a8c8ff', side: -1, rim: '#bcd8ff' },
  },
} satisfies Record<string, SelfieScene>
