import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import * as model from './models-revelry'
import * as spooky from './models-spooky'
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

const FIRE = [-0.36, 0, 0.16] as const

export const REVELRY_FX = {
  carnival: {
    headroom: 0.34,
    props: [
      { build: model.buildPlumeFan, anchor: 'right', hold: 'stick', from: 0.05, to: 0.95, animate: model.rufflePlumes },
      { build: model.buildPlumeFan, anchor: 'left', hold: 'stick', from: 0.05, to: 0.95, animate: model.rufflePlumes },
    ],
    emitters: [
      gleam({
        origin: 'stage',
        at: [0, 1.2, 0.2],
        colors: PARTY_COLORS,
        from: 0.12,
        to: 0.88,
        rate: 12,
        spread: [0.45, 0.5, 0.1],
        jitter: [0.1, 0.1, 0.05],
      }),
    ],
  },
  tambourine: {
    headroom: 0.3,
    props: [
      {
        build: model.buildPandeiro,
        anchor: 'left',
        hold: 'upright',
        tilt: [0, -0.62, 0.1],
        from: 0.05,
        to: 0.95,
        animate: model.ringJingles,
      },
    ],
    emitters: [
      gleam({
        origin: 0,
        at: [0, 0.11, 0],
        from: 0.6,
        to: 0.86,
        rate: 16,
        spread: [0.1, 0.1, 0.03],
        size: [0.02, 0.055],
      }),
    ],
  },
  'fishing-game': {
    headroom: 0.16,
    props: [
      {
        build: model.buildFishingRod,
        anchor: 'right',
        hold: 'stick',
        from: 0.05,
        to: 0.95,
        animate: model.playFishing,
      },
    ],
    emitters: [
      {
        sprite: 'drop',
        colors: [FX.sky, FX.waterLight, FX.water],
        origin: 'stage',
        at: [-0.22, 0.98, 0.4],
        from: 0.5,
        to: 0.55,
        burst: 34,
        velocity: [0, 1, 0.05],
        jitter: [0.55, 0.5, 0.3],
        gravity: 3.4,
        life: [0.5, 0.95],
        size: [0.018, 0.04],
      },
    ],
  },
  bonfire: {
    headroom: 0.34,
    props: [
      {
        build: model.buildBonfire,
        anchor: 'stage',
        hold: 'upright',
        offset: FIRE,
        from: 0.03,
        to: 0.96,
        animate: model.burn,
      },
      {
        build: model.buildBunting,
        anchor: 'stage',
        hold: 'upright',
        offset: [0, 2.02, -0.12],
        from: 0.05,
        to: 0.95,
        animate: model.flapFlags,
      },
    ],
    emitters: [
      gleam({
        origin: 'stage',
        at: [FIRE[0], 0.3, FIRE[2]],
        colors: [FX.flame, FX.orange, FX.flameCore],
        from: 0.08,
        to: 0.9,
        rate: 26,
        spread: [0.06, 0.04, 0.06],
        velocity: [0, 0.62, 0],
        jitter: [0.14, 0.2, 0.1],
        drag: 0.3,
        life: [0.8, 1.8],
        size: [0.012, 0.03],
        sway: 0.5,
      }),
    ],
  },
  pumpkin: {
    headroom: 0.16,
    props: [
      {
        build: spooky.buildJackOLantern,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.07, 0.02],
        from: 0.18,
        to: 0.88,
        animate: spooky.lightPumpkin,
      },
    ],
    emitters: [
      gleam({
        origin: 0,
        at: [0, 0.1, 0],
        colors: [FX.orange, FX.violet, FX.lemon],
        from: 0.28,
        to: 0.8,
        rate: 14,
        spread: [0.1, 0.04, 0.05],
        velocity: [0, 0.3, 0],
        jitter: [0.12, 0.1, 0.08],
        size: [0.018, 0.05],
      }),
    ],
  },
  ghost: {
    headroom: 0.16,
    throws: {
      build: spooky.buildGhost,
      anchor: 'stage',
      hold: 'upright',
      from: 0.06,
      release: spooky.GHOST_CHARGES,
      arrives: 0.7,
      arc: 0.12,
      spin: [0, 0, 0.3],
      steady: true,
      animate: spooky.haunt,
    },
  },
  d20: {
    headroom: 0.05,
    throws: {
      build: spooky.buildD20,
      anchor: 'mid',
      hold: 'upright',
      offset: [0, 0.035, 0.005],
      from: 0.18,
      release: 0.53,
      arrives: 0.4,
      arc: 0.12,
      spin: [11, 7, 3],
      animate: spooky.shakeDie,
    },
    emitters: [gleam({ origin: 'mid', at: [0, 0.05, 0], from: 0.22, to: 0.42, rate: 14, size: [0.02, 0.055] })],
  },
  potion: {
    headroom: 0.05,
    props: [
      {
        build: spooky.buildPotion,
        anchor: 'right',
        hold: 'stick',
        offset: [0, 0.03, 0],
        straw: spooky.FLASK_LIP,
        from: 0.05,
        to: 0.94,
        animate: spooky.brewPotion,
      },
    ],
    emitters: [
      gleam({
        origin: 'stage',
        at: [0, 0.1, 0],
        colors: [FX.violet, FX.pink, FX.mint, FX.white],
        from: 0.64,
        to: 0.86,
        burst: 40,
        rate: 44,
        spread: [0.3, 0.05, 0.3],
        clear: 0.18,
        velocity: [0, 1.15, 0],
        jitter: [0.05, 0.35, 0.05],
        drag: 0.3,
        life: [0.8, 1.5],
        size: [0.025, 0.07],
      }),
    ],
  },
} satisfies Record<string, ActionFx>
