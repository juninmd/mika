import { FX } from '../../../lib/fx-palette'
import { buildMidnightBoard, tickMidnightBoard } from './models-midnight'
import type { ActionFx } from './prop-types'

/** Midnight as a share of the emote (`emote-midnight.ts`). */
const ZERO = 60 / 64.8

export const MIDNIGHT_FX = {
  midnight: {
    headroom: 0.3,
    props: [
      {
        build: buildMidnightBoard,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.035, 0.02],
        from: 0.02,
        to: 0.985,
        animate: tickMidnightBoard,
      },
    ],
    emitters: [
      {
        sprite: 'gleam',
        colors: [FX.white, FX.lemon, FX.gold],
        origin: 0,
        at: [0, 0.05, 0.02],
        from: ZERO,
        to: 0.98,
        burst: 40,
        rate: 24,
        spread: [0.16, 0.1, 0.02],
        velocity: [0, 0.1, 0.05],
        jitter: [0.5, 0.5, 0.25],
        drag: 1.6,
        life: [0.4, 1],
        size: [0.03, 0.09],
        spin: 2,
        glow: true,
      },
    ],
  },
} satisfies Record<string, ActionFx>
