import type { Object3D } from 'three'
import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import { RING } from '../emotes/emote-junina'
import * as capoeira from './models-berimbau'
import * as life from './models-brazil-life'
import { buildBonfire, buildBunting, burn, flapFlags } from './models-revelry'
import type { ActionFx, EmitterSpec, PropClock, PropSpec, Vec } from './prop-types'

const bunting = (anchor: 'stage' | 'floor', offset: Vec): PropSpec => ({
  build: buildBunting,
  anchor,
  hold: 'upright',
  offset,
  from: 0.05,
  to: 0.95,
  animate: flapFlags,
})

const confetti = (from: number, to: number, rate: number): EmitterSpec => ({
  sprite: 'paper',
  colors: PARTY_COLORS,
  origin: 'floor',
  at: [0, 2, 0.05],
  from,
  to,
  rate,
  spread: [0.45, 0.03, 0.15],
  velocity: [0, -0.35, 0],
  jitter: [0.12, 0.1, 0.08],
  gravity: 0.25,
  drag: 0.8,
  sway: 0.4,
  life: [2, 3.2],
  size: [0.014, 0.028],
  spin: 5,
})

const embers = (at: Vec): EmitterSpec => ({
  sprite: 'gleam',
  colors: [FX.flame, FX.orange, FX.flameCore],
  origin: 'floor',
  at,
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
  glow: true,
})

/** A fire to dance around, not to toast marshmallows on. */
function bigFire(root: Object3D, clock: PropClock): void {
  burn(root, clock)
  root.scale.multiplyScalar(1.35)
}

export const BRAZIL_LIFE_FX = {
  'junina-dress': {
    headroom: 0.3,
    props: [bunting('floor', [0, 2.02, -0.12])],
    emitters: [
      {
        sprite: 'gleam',
        colors: [FX.lemon, FX.pink, FX.white],
        origin: 'stage',
        at: [0, 0.8, 0],
        from: 0.31,
        to: 0.33,
        burst: 46,
        spread: [0.2, 0.3, 0.2],
        velocity: [0, 0.2, 0],
        jitter: [0.8, 0.5, 0.6],
        drag: 1.6,
        life: [0.5, 1.1],
        size: [0.03, 0.08],
        glow: true,
      },
      confetti(0.32, 0.8, 16),
    ],
  },
  quadrilha: { headroom: 0.34, props: [bunting('floor', [0, 2.04, -0.12])], emitters: [confetti(0.44, 0.86, 14)] },
  'bonfire-dance': {
    headroom: 0.36,
    props: [
      {
        build: buildBonfire,
        anchor: 'floor',
        hold: 'upright',
        offset: [0, 0, -RING.z],
        from: 0.02,
        to: 0.97,
        animate: bigFire,
      },
      bunting('floor', [0, 2.04, 0]),
    ],
    emitters: [embers([0, 0.3, -RING.z])],
  },
  pray: {
    headroom: 0.12,
    props: [
      {
        build: life.buildRosary,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.03, 0.01],
        from: 0.2,
        to: 0.83,
        animate: life.swingRosary,
      },
      {
        build: life.buildLightBeam,
        anchor: 'floor',
        hold: 'upright',
        offset: [0, 0, -0.45],
        from: 0.18,
        to: 0.94,
        animate: life.breatheLight,
      },
    ],
    emitters: [
      {
        sprite: 'glow',
        colors: [FX.flameCore, FX.white],
        origin: 'floor',
        at: [0, 1, 0],
        from: 0.26,
        to: 0.82,
        rate: 7,
        spread: [0.28, 0.4, 0.15],
        velocity: [0, 0.09, 0],
        jitter: [0.03, 0.04, 0.03],
        sway: 0.2,
        life: [1.4, 2.6],
        size: [0.012, 0.03],
        glow: true,
      },
    ],
  },
  'dentist-fear': {
    props: [
      { build: life.buildDrill, anchor: 'mouth', hold: 'upright', from: 0.04, to: 0.72, animate: life.menaceRight },
      {
        build: life.buildDentalMirror,
        anchor: 'mouth',
        hold: 'upright',
        from: 0.04,
        to: 0.72,
        animate: life.menaceLeft,
      },
    ],
    emitters: [
      {
        sprite: 'drop',
        colors: [FX.waterLight, FX.white],
        origin: 'mouth',
        at: [0, 0.14, 0],
        from: 0.2,
        to: 0.62,
        rate: 6,
        spread: [0.1, 0.03, 0.02],
        velocity: [0, 0.22, 0.02],
        jitter: [0.3, 0.1, 0.05],
        gravity: 1.2,
        life: [0.5, 0.8],
        size: [0.014, 0.026],
      },
    ],
  },
  football: {
    headroom: 0.64,
    props: [
      { build: life.buildFootball, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.92, animate: life.flyBall },
    ],
  },
  kite: {
    headroom: 0.62,
    props: [
      { build: life.buildKite, anchor: 'right', hold: 'upright', from: 0.05, to: 0.94, animate: life.flyKite },
      { build: life.buildKiteReel, anchor: 'left', hold: 'stick', from: 0.05, to: 0.94 },
    ],
  },
  berimbau: {
    headroom: 0.12,
    props: [
      {
        build: capoeira.buildBerimbau,
        anchor: 'left',
        hold: 'upright',
        from: 0.05,
        to: 0.94,
        animate: capoeira.ringString,
      },
      { build: capoeira.buildBaqueta, anchor: 'right', hold: 'stick', from: 0.05, to: 0.94 },
    ],
    emitters: [
      {
        sprite: 'note',
        colors: PARTY_COLORS,
        origin: 0,
        at: [0.1, 0.1, 0.05],
        from: 0.22,
        to: 0.86,
        rate: 4,
        spread: [0.05, 0.1, 0.02],
        velocity: [0.12, 0.28, 0.03],
        jitter: [0.1, 0.06, 0.03],
        sway: 0.15,
        life: [1, 1.7],
        size: [0.05, 0.085],
      },
    ],
  },
} satisfies Record<string, ActionFx>
