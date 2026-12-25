import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import * as magic from './models-magic'
import * as party from './models-party'
import type { ActionFx } from './prop-types'

/** Objects and particles of the actions that existed before the emote pages. */
export const CLASSIC_FX = {
  drink: {
    props: [{ build: party.buildBottle, anchor: 'right', hold: 'stick', from: 0.04, to: 0.96 }],
  },
  reading: {
    props: [
      {
        build: magic.buildBook,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, -0.035, -0.045],
        tilt: [-0.95, 0, 0],
        from: 0.16,
        to: 0.86,
      },
    ],
  },
  heart: {
    emitters: [
      {
        sprite: 'heart',
        colors: [FX.rose, FX.pink, FX.label],
        origin: 'mid',
        from: 0.3,
        to: 0.75,
        rate: 12,
        spread: [0.06, 0.02, 0.02],
        velocity: [0, 0.32, 0.05],
        jitter: [0.2, 0.1, 0.05],
        sway: 0.12,
        life: [1.1, 1.9],
        size: [0.04, 0.09],
      },
    ],
  },
  tada: {
    emitters: [
      {
        sprite: 'star',
        colors: PARTY_COLORS,
        origin: 'stage',
        at: [0, 1.25, 0.1],
        from: 0.3,
        to: 0.32,
        burst: 60,
        spread: [0.35, 0.1, 0.05],
        velocity: [0, 1.3, 0.2],
        jitter: [1.1, 0.6, 0.3],
        gravity: 2.2,
        drag: 0.8,
        life: [0.9, 1.7],
        size: [0.03, 0.075],
        spin: 4,
      },
    ],
  },
  focus: {
    props: [
      {
        build: magic.buildGamepad,
        anchor: 'mid',
        hold: 'upright',
        offset: [0, 0.01, 0.01],
        tilt: [0.5, 0, 0],
        from: 0.16,
        to: 0.86,
      },
    ],
  },
  disco: {
    headroom: 0.3,
    props: [
      {
        build: magic.buildMirrorBall,
        anchor: 'stage',
        hold: 'upright',
        offset: [0.34, 1.78, -0.1],
        from: 0.04,
        to: 0.96,
        animate: magic.spinBall,
      },
    ],
    emitters: [
      {
        sprite: 'glow',
        colors: PARTY_COLORS,
        origin: 'stage',
        at: [0, 1, -0.25],
        from: 0.08,
        to: 0.88,
        rate: 20,
        spread: [0.75, 0.85, 0.1],
        velocity: [0.25, 0, 0],
        jitter: [0.1, 0.06, 0],
        life: [0.6, 1.3],
        size: [0.06, 0.16],
        glow: true,
      },
    ],
  },
} satisfies Record<string, ActionFx>
