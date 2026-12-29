import { FX } from '../../../lib/fx-palette'
import * as vanity from './models-daily-vanity'
import type { ActionFx, EmitterSpec, Vec } from './prop-types'

export const gleams = (origin: EmitterSpec['origin'], at: Vec, from: number, to: number, rate = 7): EmitterSpec => ({
  sprite: 'gleam',
  colors: [FX.white, FX.lemon],
  origin,
  at,
  from,
  to,
  rate,
  spread: [0.06, 0.05, 0.03],
  velocity: [0, 0.03, 0],
  jitter: [0.02, 0.02, 0.01],
  life: [0.4, 0.8],
  size: [0.025, 0.055],
  glow: true,
})

/** One press of the atomiser: a cone of mist out of the nozzle. */
const spritz = (at: number, velocity: Vec, burst = 12): EmitterSpec => ({
  sprite: 'glow',
  // Dark on purpose: added light piles up into a hard white blot.
  colors: [FX.storm, FX.storm, FX.violetDeep],
  origin: 0,
  at: vanity.ATOMISER,
  from: at,
  to: at + 0.01,
  burst,
  spread: [0.006, 0.006, 0.006],
  velocity,
  jitter: [0.2, 0.2, 0.2],
  drag: 1.8,
  life: [0.5, 1.2],
  size: [0.026, 0.05],
  glow: true,
})

/** At the dressing table. */
export const DAILY_VANITY_FX = {
  'comb-hair': {
    props: [
      { build: vanity.buildComb, anchor: 'right', hold: 'stick', offset: [0, 0, 0.012], from: 0.05, to: 0.94 },
      { build: vanity.buildHandMirror, anchor: 'left', hold: 'upright', tilt: [0, -2.7, 0], from: 0.05, to: 0.94 },
    ],
    emitters: [
      gleams('right', [0.05, 0.05, 0], 0.32, 0.44, 12),
      gleams('right', [0.05, 0.05, 0], 0.6, 0.72, 12),
      gleams('head', [0, 0.16, 0.05], 0.7, 0.9, 8),
    ],
  },
  'hair-dryer': {
    props: [
      { build: vanity.buildHairDryer, anchor: 'right', hold: 'stick', from: 0.05, to: 0.94, animate: vanity.humDryer },
    ],
    emitters: [
      {
        sprite: 'glow',
        colors: [FX.storm, FX.steelDeep],
        origin: 0,
        at: [vanity.NOZZLE, 0.078, 0],
        from: 0.2,
        to: 0.84,
        rate: 26,
        spread: [0.005, 0.015, 0.015],
        velocity: [0.75, 0.03, -0.18],
        jitter: [0.12, 0.09, 0.09],
        drag: 0.8,
        life: [0.35, 0.6],
        size: [0.05, 0.1],
        glow: true,
      },
      {
        sprite: 'heart',
        colors: [FX.pink, FX.label],
        origin: 'head',
        at: [0.12, 0.2, 0],
        from: 0.4,
        to: 0.84,
        rate: 3,
        spread: [0.06, 0.03, 0.02],
        velocity: [0.26, 0.2, 0],
        jitter: [0.08, 0.06, 0.03],
        sway: 0.2,
        life: [0.9, 1.4],
        size: [0.025, 0.045],
      },
    ],
  },
  lipstick: {
    props: [
      {
        build: vanity.buildLipstick,
        anchor: 'right',
        hold: 'stick',
        straw: vanity.LIPSTICK_TIP,
        from: 0.05,
        to: 0.94,
        animate: vanity.twistLipstick,
      },
      { build: vanity.buildCompact, anchor: 'left', hold: 'upright', tilt: [0, 2.75, 0], from: 0.05, to: 0.94 },
    ],
    emitters: [
      {
        sprite: 'heart',
        colors: [FX.lipstick, FX.pink],
        origin: 'mouth',
        at: [0.11, 0, 0.05],
        from: 0.7,
        to: 0.71,
        burst: 9,
        spread: [0.01, 0.01, 0],
        velocity: [0.2, 0.18, 0.12],
        jitter: [0.24, 0.12, 0.08],
        sway: 0.15,
        life: [0.9, 1.5],
        size: [0.03, 0.06],
      },
      gleams('mouth', [0, 0, 0.02], 0.64, 0.84, 5),
    ],
  },
  perfume: {
    headroom: 0.1,
    props: [
      { build: vanity.buildPerfume, anchor: 'right', hold: 'stick', from: 0.05, to: 0.94, animate: vanity.pressPump },
    ],
    emitters: [
      spritz(vanity.SPRITZ[0], [0.45, 0.02, -0.3]),
      spritz(vanity.SPRITZ[1], [0.45, 0.02, -0.3]),
      {
        ...spritz(vanity.SPRITZ[2], [0.8, -0.3, 0.2], 24),
        jitter: [0.36, 0.3, 0.2],
        life: [0.9, 2.2],
        size: [0.04, 0.09],
      },
      {
        sprite: 'petal',
        colors: [FX.pink, FX.label, FX.violet],
        origin: 'head',
        at: [0, 0.22, 0.08],
        from: 0.54,
        to: 0.84,
        rate: 9,
        spread: [0.24, 0.06, 0.06],
        velocity: [0.02, -0.16, 0.03],
        jitter: [0.12, 0.06, 0.04],
        sway: 0.25,
        spin: 2,
        life: [1.2, 2],
        size: [0.022, 0.04],
      },
    ],
  },
} satisfies Record<string, ActionFx>
