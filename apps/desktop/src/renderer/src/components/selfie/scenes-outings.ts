/** Places to go with somebody. */
import {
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
  type SelfieScene,
  shape,
  through,
  vertical,
  PHOTO_WIDTH as W,
} from './scene-kit'

function cafe(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#5a3a28'],
    [0.7, '#8a5c3c'],
    [1, '#3e271b'],
  ])
  const outside = vertical(
    ctx,
    [
      [0, '#ffe7b8'],
      [0.6, '#ffc98c'],
      [1, '#d99a6b'],
    ],
    150,
    700,
  )
  rect(ctx, outside, 40, 150, 360, 550, 10)
  through(ctx, 0.55, 'source-over', () => {
    disc(ctx, '#7fae6a', 120, 560, 110)
    disc(ctx, '#96bf74', 300, 600, 130)
  })
  for (const x of [156, 276]) rect(ctx, '#4a2e1f', x, 150, 12, 550)
  rect(ctx, '#4a2e1f', 40, 410, 360, 12)
  rect(ctx, '#2f3d36', 520, 210, 330, 260, 8)
  for (const [y, w] of [
    [260, 170],
    [300, 230],
    [340, 200],
    [380, 240],
    [420, 150],
  ] as const) {
    line(ctx, '#e9efe4', 6, [
      [560, y],
      [560 + w, y],
    ])
  }
  rect(ctx, '#3e271b', 500, 640, W - 500, 18)
  for (const x of [540, 610, 680, 750, 820]) rect(ctx, x % 140 ? '#f4e3c8' : '#d98a6a', x, 590, 46, 50, 8)
  rect(ctx, '#6d452d', 0, 830, W, H - 830)
  rect(ctx, '#a06f49', 0, 820, W, 18)
  for (const [x, y] of [
    [470, 170],
    [690, 130],
    [860, 180],
  ] as const) {
    line(ctx, '#2b1a12', 5, [
      [x, 0],
      [x, y],
    ])
    shape(ctx, '#2b1a12', [
      [x - 16, y],
      [x + 16, y],
      [x + 54, y + 48],
      [x - 54, y + 48],
    ])
    halo(ctx, '#ffcf80', x, y + 56, 230, 0.8)
    disc(ctx, '#fff2cf', x, y + 54, 22)
  }
}

const CABINETS = [
  [-30, '#ff4f9a', '#4fd8ff'],
  [150, '#6a5bff', '#ffd84f'],
  [600, '#22c7a9', '#ff7fd0'],
  [775, '#ff8a2a', '#7fe8ff'],
] as const

function arcade({ ctx, random }: Layer): void {
  backdrop(ctx, [
    [0, '#150a2e'],
    [0.75, '#32125c'],
    [1, '#12071f'],
  ])
  for (const [x, body, screen] of CABINETS) {
    rect(ctx, body, x, 380, 165, 640, 14)
    rect(ctx, '#fff4d8', x + 12, 396, 141, 56, 8)
    rect(ctx, '#0d0719', x + 14, 476, 137, 150, 8)
    rect(ctx, screen, x + 26, 488, 113, 126, 4)
    for (let i = 0; i < 9; i++)
      rect(ctx, '#0d0719', x + 30 + Math.floor(random() * 9) * 12, 494 + Math.floor(random() * 9) * 13, 12, 12)
    halo(ctx, screen, x + 82, 550, 230, 0.5)
    rect(ctx, '#1f1236', x - 4, 650, 173, 44, 8)
    for (const [dx, color] of [
      [44, '#ff3b5c'],
      [96, '#ffe14d'],
      [126, '#4fe0b0'],
    ] as const)
      disc(ctx, color, x + dx, 670, 10)
  }
  line(ctx, '#ff5fd2', 14, [
    [250, 250],
    [330, 150],
    [570, 150],
    [650, 250],
  ])
  line(ctx, '#53e6ff', 10, [
    [300, 260],
    [360, 190],
    [540, 190],
    [600, 260],
  ])
  halo(ctx, '#ff5fd2', 450, 190, 420, 0.5)
}

function party({ ctx, random }: Layer): void {
  backdrop(ctx, [
    [0, '#ffd3e4'],
    [0.6, '#ffc0a8'],
    [1, '#f2a0b8'],
  ])
  const flags = ['#ff6f91', '#ffd84f', '#5fd0c5', '#8a7bff', '#ff9a4f']
  for (const [y, sag] of [
    [70, 90],
    [190, 120],
  ] as const) {
    for (let i = 0; i < 12; i++) {
      const x = i * 78 - 10
      const top = y + sag * (1 - ((x - W / 2) / (W / 2)) ** 2)
      shape(ctx, flags[i % flags.length] as string, [
        [x, top],
        [x + 62, top + 4],
        [x + 31, top + 74],
      ])
    }
  }
  for (const [x, y, color] of [
    [70, 520, '#ff6f91'],
    [160, 400, '#8a7bff'],
    [90, 700, '#ffd84f'],
    [780, 420, '#5fd0c5'],
    [850, 580, '#ff9a4f'],
    [740, 640, '#ff6f91'],
  ] as const) {
    line(ctx, '#ffffff', 3, [
      [x, y + 80],
      [x + between(random, -20, 20), H],
    ])
    disc(ctx, color, x, y, 72, 1.2)
    through(ctx, 0.5, 'source-over', () => disc(ctx, '#ffffff', x - 24, y - 34, 14, 1.4))
  }
}

const CONFETTI = ['#ff4f7f', '#ffd84f', '#4fd0c0', '#7a6bff', '#ffffff'] as const

export const OUTINGS = {
  cafe: {
    paint: cafe,
    blur: 9,
    lights: (layer) => bokeh(layer, ['#ffd38a', '#ffe9c0'], 16, { x: [0, W], y: [40, 520] }, [12, 34]),
    light: { air: '#fff0dc', key: '#ffd9a0', side: -1, rim: '#ffe2b0' },
  },
  arcade: {
    paint: arcade,
    blur: 8,
    lights: (layer) => bokeh(layer, ['#ff6fd8', '#5fe2ff', '#ffe070'], 20, { x: [0, W], y: [20, 420] }, [10, 32]),
    light: { air: '#e2d0ff', key: '#ff8fdc', side: -1, rim: '#5fe2ff' },
  },
  party: {
    paint: party,
    blur: 6,
    front: (layer) =>
      drift(layer, 60, [10, 24], (ctx, size, random) =>
        rect(ctx, pick(random, CONFETTI), -size / 2, -size / 4, size, size / 2, 2),
      ),
    light: { air: '#fff2f2', key: '#ffe6b8', side: 1, rim: '#ffffff' },
  },
} satisfies Record<string, SelfieScene>
