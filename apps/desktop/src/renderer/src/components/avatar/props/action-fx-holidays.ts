import { FX } from '../../../lib/fx-palette'
import * as holiday from './models-holidays'
import * as spring from './models-spring'
import type { ActionFx, EmitterSpec } from './prop-types'

type Cue = Pick<EmitterSpec, 'origin' | 'from' | 'to'> & Partial<EmitterSpec>

const gleam = (cue: Cue): EmitterSpec => ({
  sprite: 'gleam',
  colors: [FX.white, FX.lemon, FX.gold],
  velocity: [0, 0.1, 0.05],
  jitter: [0.45, 0.45, 0.2],
  drag: 1.6,
  life: [0.35, 0.9],
  size: [0.03, 0.09],
  spin: 2,
  glow: true,
  ...cue,
})

const hearts = (cue: Cue): EmitterSpec => ({
  sprite: 'heart',
  colors: [FX.rose, FX.pink, FX.label],
  velocity: [0, 0.34, 0.08],
  jitter: [0.2, 0.12, 0.08],
  drag: 0.6,
  life: [0.9, 1.7],
  size: [0.03, 0.065],
  sway: 0.3,
  ...cue,
})

export const HOLIDAY_FX = {
  'santa-gift': {
    headroom: 0.09,
    props: [
      {
        build: holiday.buildGiftSack,
        anchor: 'left',
        hold: 'upright',
        offset: [0.01, -0.01, 0.02],
        from: 0.04,
        to: 0.95,
        animate: holiday.swingSack,
      },
    ],
    throws: {
      build: holiday.buildPresent,
      anchor: 'right',
      hold: 'palm',
      from: 0.29,
      release: 0.55,
      arrives: 0.5,
      arc: 0.1,
      spin: [6, 4, 0],
    },
    emitters: [gleam({ origin: 'right', at: [0, 0.08, 0.02], from: 0.3, to: 0.4, burst: 14 })],
  },
  'christmas-tree': {
    headroom: 0.09,
    props: [
      { build: holiday.buildFir, anchor: 'left', hold: 'upright', from: 0.05, to: 0.94, animate: holiday.lightFir },
      {
        build: holiday.buildTreeStar,
        anchor: 'right',
        hold: 'upright',
        offset: [0.03, 0.01, 0.02],
        from: 0.12,
        to: 0.44,
      },
    ],
    emitters: [
      gleam({ origin: 0, at: [0, holiday.TREE_TOP, 0], from: 0.42, to: 0.5, burst: 22, rate: 10 }),
      {
        sprite: 'gleam',
        colors: [FX.snow, FX.white, FX.waterLight],
        origin: 'stage',
        at: [0, 1.95, 0.1],
        from: 0.44,
        to: 0.86,
        rate: 26,
        spread: [0.55, 0.05, 0.3],
        velocity: [0, -0.34, 0],
        jitter: [0.08, 0.08, 0.05],
        life: [2, 3.2],
        size: [0.022, 0.045],
        sway: 0.4,
        spin: 1,
      },
    ],
  },
  fireworks: {
    headroom: 0.24,
    props: [
      {
        build: holiday.buildRocket,
        anchor: 'right',
        hold: 'upright',
        from: 0.05,
        to: 0.6,
        animate: holiday.launchRocket,
      },
    ],
    emitters: [
      gleam({
        origin: 0,
        at: [0, 0.03, 0],
        colors: [FX.flameCore, FX.gold, FX.orange],
        from: 0.14,
        to: 0.46,
        rate: 90,
        velocity: [0, -0.5, 0.05],
        jitter: [0.24, 0.24, 0.16],
        life: [0.25, 0.6],
        size: [0.016, 0.045],
      }),
    ],
  },
  countdown: {
    headroom: 0.3,
    props: [
      {
        build: holiday.buildCountdown,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.035, 0.02],
        from: 0.18,
        to: 0.86,
        animate: holiday.countDown,
      },
    ],
    emitters: [
      gleam({ origin: 0, at: [0, 0.05, 0.02], from: 0.55, to: 0.8, burst: 26, rate: 16, spread: [0.16, 0.1, 0.02] }),
    ],
  },
  'easter-egg': {
    headroom: 0.12,
    props: [
      {
        build: spring.buildEasterEgg,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.065, 0.015],
        from: 0.18,
        to: 0.84,
        animate: spring.crackEgg,
      },
    ],
    emitters: [
      gleam({ origin: 0, at: [0, 0.03, 0], from: 0.51, to: 0.74, burst: 26, rate: 20, velocity: [0, 0.45, 0.05] }),
    ],
  },
  'egg-hunt': {
    headroom: 0.12,
    props: [
      {
        build: spring.buildEggBasket,
        anchor: 'left',
        hold: 'upright',
        from: 0.05,
        to: 0.95,
        animate: spring.fillBasket,
      },
      { build: spring.buildSmallEgg, anchor: 'right', hold: 'upright', offset: [0, 0.03, 0.02], from: 0.41, to: 0.71 },
    ],
    emitters: [
      gleam({ origin: 'right', at: [0, 0.04, 0.03], from: 0.45, to: 0.56, burst: 16, rate: 10 }),
      gleam({ origin: 'left', at: [0, -0.08, 0.03], from: 0.71, to: 0.76, burst: 12 }),
    ],
  },
  'love-letter': {
    headroom: 0.05,
    props: [
      {
        build: spring.buildLoveLetter,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.03, 0.025],
        from: 0.18,
        to: 0.86,
        animate: spring.openLetter,
      },
    ],
    emitters: [
      hearts({ origin: 0, at: [0, 0.07, 0.01], from: 0.54, to: 0.82, burst: 10, rate: 14, spread: [0.05, 0.01, 0.01] }),
      hearts({ origin: 0, at: [0, 0.08, 0], from: 0.24, to: 0.4, rate: 3, size: [0.02, 0.035] }),
    ],
  },
  'chocolate-box': {
    headroom: 0.05,
    props: [
      {
        build: spring.buildChocolateBox,
        anchor: 'left',
        hold: 'upright',
        offset: [-0.01, 0.004, 0.02],
        tilt: [0.5, 0, 0],
        from: 0.16,
        to: 0.94,
        animate: spring.offerChocolates,
      },
      {
        build: spring.buildSweet,
        anchor: 'right',
        hold: 'upright',
        offset: [0.028, 0.004, 0.01],
        from: 0.355,
        to: 0.55,
      },
    ],
    emitters: [hearts({ origin: 'mouth', at: [0.02, 0.05, 0.05], from: 0.62, to: 0.84, burst: 4, rate: 7 })],
  },
} satisfies Record<string, ActionFx>
