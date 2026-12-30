/** Nights out. */
import {
  backdrop,
  between,
  bokeh,
  disc,
  PHOTO_HEIGHT as H,
  halo,
  type Layer,
  line,
  pick,
  rect,
  ridge,
  type SelfieScene,
  shape,
  stars,
  through,
  vertical,
  PHOTO_WIDTH as W,
} from './scene-kit'

/** One row of buildings across the picture, with some windows lit. */
function skyline({ ctx, random }: Layer, shade: string, low: number, high: number): void {
  for (let x = -30; x < W; ) {
    const w = between(random, 80, 150)
    const top = between(random, low, high)
    rect(ctx, shade, x, top, w, H - top)
    for (let y = top + 20; y < H; y += 32)
      for (let at = x + 12; at < x + w - 18; at += 26)
        if (random() > 0.5) rect(ctx, pick(random, ['#ffd98a', '#ff9fd0', '#8fe0ff']), at, y, 13, 17)
    x += w + between(random, 0, 16)
  }
}

function cityNight(layer: Layer): void {
  const { ctx } = layer
  backdrop(ctx, [
    [0, '#120b33'],
    [0.5, '#3b1c6b'],
    [1, '#c2447f'],
  ])
  skyline(layer, '#2a1650', 180, 420)
  skyline(layer, '#1a0e38', 330, 620)
  for (const [x, y, w, h, color] of [
    [40, 470, 74, 270, '#ff4fb0'],
    [770, 420, 84, 240, '#3fe0ff'],
    [640, 640, 150, 66, '#ffd84f'],
  ] as const) {
    rect(ctx, color, x, y, w, h, 10)
    rect(ctx, '#1a0e38', x + 9, y + 9, w - 18, h - 18, 6)
    for (let at = y + 24; at < y + h - 24; at += 48) rect(ctx, color, x + w * 0.3, at, w * 0.4, 28, 5)
    halo(ctx, color, x + w / 2, y + h / 2, 280, 0.55)
  }
}

function concert({ ctx, random }: Layer): void {
  backdrop(ctx, [
    [0, '#10062b'],
    [0.7, '#4a1470'],
    [1, '#1a0830'],
  ])
  rect(ctx, '#2a1148', 90, 330, 720, 330, 12)
  const screen = ctx.createLinearGradient(110, 350, 790, 640)
  screen.addColorStop(0, '#ff5fc0')
  screen.addColorStop(0.5, '#7a6bff')
  screen.addColorStop(1, '#3fe0ff')
  rect(ctx, screen, 110, 350, 680, 290, 6)
  for (const [x, to, color] of [
    [120, 420, '#ff5fc0'],
    [330, 120, '#5fe2ff'],
    [570, 800, '#ffe070'],
    [780, 470, '#a07bff'],
  ] as const) {
    through(ctx, 0.42, 'lighter', () =>
      shape(
        ctx,
        vertical(
          ctx,
          [
            [0, color],
            [1, `${color}00`],
          ],
          0,
          900,
        ),
        [
          [x - 14, 0],
          [x + 14, 0],
          [to + 150, 900],
          [to - 150, 900],
        ],
      ),
    )
    halo(ctx, color, x, 10, 150, 0.9)
  }
  for (const [y, shade] of [
    [800, '#2a0f45'],
    [890, '#14061f'],
  ] as const)
    for (let x = -20; x < W; x += 78) {
      const top = y + between(random, -26, 26)
      disc(ctx, shade, x, top, 40)
      rect(ctx, shade, x - 56, top + 34, 112, H, 30)
      if (random() > 0.45) {
        const tilt = between(random, -26, 26)
        line(ctx, pick(random, ['#ff8fd8', '#7fecff', '#fff09a']), 13, [
          [x + 34, top - 40],
          [x + 34 + tilt, top - 150],
        ])
      }
    }
}

const SPARKS = ['#ffd84f', '#ff6fa8', '#7fe0ff', '#b79bff', '#9fffc0'] as const

function fireworks(layer: Layer): void {
  const { ctx, random } = layer
  backdrop(ctx, [
    [0, '#070a2a'],
    [0.7, '#24215e'],
    [1, '#5a3a78'],
  ])
  stars(layer, 70, 600)
  for (const [x, y, r] of [
    [170, 270, 200],
    [710, 210, 230],
    [460, 110, 130],
    [820, 560, 130],
    [90, 610, 120],
  ] as const) {
    const color = pick(random, SPARKS)
    halo(ctx, color, x, y, r * 1.25, 0.5)
    for (let i = 0; i < 26; i++) {
      const turn = (i / 26) * Math.PI * 2
      const [far, near] = [r * between(random, 0.82, 1), r * 0.28]
      line(ctx, color, 5, [
        [x + Math.cos(turn) * near, y + Math.sin(turn) * near],
        [x + Math.cos(turn) * far, y + Math.sin(turn) * far + far * 0.08],
      ])
      disc(ctx, '#ffffff', x + Math.cos(turn) * far, y + Math.sin(turn) * far + far * 0.08, 6)
    }
  }
  ridge(layer, '#14123a', 830, 34, 90)
}

export const NIGHTS = {
  'city-night': {
    paint: cityNight,
    blur: 11,
    lights: (layer) => bokeh(layer, ['#ff7fc4', '#7fe0ff', '#ffd98a', '#b08bff'], 34, { x: [0, W], y: [240, 1100] }),
    light: { air: '#dccbf5', key: '#ff8fcf', side: -1, rim: '#5fe2ff' },
  },
  concert: {
    paint: concert,
    blur: 7,
    lights: (layer) => bokeh(layer, ['#ff7fd4', '#7fecff', '#ffe88a'], 24, { x: [0, W], y: [40, 760] }, [8, 30]),
    light: { air: '#dcc8ff', key: '#ff80d0', side: 1, rim: '#6fe6ff' },
  },
  fireworks: {
    paint: fireworks,
    blur: 3,
    lights: (layer) => bokeh(layer, ['#ffd98a', '#ff9fb8', '#8fd8ff'], 26, { x: [0, W], y: [820, 1160] }, [10, 30]),
    light: { air: '#d2ccf5', key: '#ffd27a', side: 1, rim: '#ff9fc4' },
  },
} satisfies Record<string, SelfieScene>
