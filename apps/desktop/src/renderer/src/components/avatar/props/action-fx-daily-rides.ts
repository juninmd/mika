import { FX } from '../../../lib/fx-palette'
import * as bus from './models-daily-bus'
import * as jet from './models-daily-jet'
import { buildPhone } from './models-daily-phone'
import * as ride from './models-daily-rides'
import type { ActionFx, EmitterSpec, Vec } from './prop-types'

const smoke = (at: Vec, from: number, to: number, velocity: Vec, rate = 14): EmitterSpec => ({
  sprite: 'puff',
  colors: [FX.snowShade, FX.waterLight],
  origin: 'floor',
  at,
  from,
  to,
  rate,
  spread: [0.05, 0.02, 0.05],
  velocity,
  jitter: [0.1, 0.06, 0.05],
  drag: 1.2,
  life: [0.5, 1],
  size: [0.03, 0.075],
})

export const DAILY_RIDE_FX = {
  'hail-taxi': {
    headroom: 0.1,
    props: [
      {
        build: ride.buildTaxi,
        anchor: 'floor',
        hold: 'upright',
        offset: [0, 0, -0.55],
        from: 0.38,
        to: 0.99,
        animate: ride.rollTaxi,
      },
    ],
    emitters: [
      {
        sprite: 'note',
        colors: [FX.gold, FX.white],
        origin: 'mouth',
        at: [-0.03, 0.02, 0.06],
        from: 0.46,
        to: 0.54,
        rate: 14,
        spread: [0.01, 0.01, 0.01],
        velocity: [-0.3, 0.16, 0.05],
        jitter: [0.1, 0.1, 0.03],
        life: [0.5, 0.9],
        size: [0.04, 0.065],
      },
      smoke([-0.45, 0.05, -0.3], 0.56, 0.66, [-0.25, 0.12, 0.05], 26),
      smoke([0.2, 0.05, -0.3], 0.56, 0.62, [0.2, 0.1, 0.05], 18),
    ],
  },
  'drive-car': {
    props: [
      { build: ride.buildConvertible, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.97, animate: ride.driveCar },
      {
        build: ride.buildSteeringWheel,
        anchor: 'mid',
        hold: 'upright',
        tilt: [-0.32, 0, 0],
        offset: [0, -0.02, 0],
        from: 0.12,
        to: 0.7,
        animate: ride.steer,
      },
    ],
    emitters: [
      smoke([-0.5, 0.08, 0.2], 0.1, 0.9, [-0.2, 0.1, -0.5]),
      smoke([0.5, 0.08, 0.2], 0.1, 0.9, [0.2, 0.1, -0.5]),
      {
        sprite: 'note',
        colors: [FX.lemon, FX.mint, FX.pink],
        origin: 'floor',
        at: [0.3, 1.05, 0.4],
        from: 0.3,
        to: 0.88,
        rate: 3,
        spread: [0.08, 0.02, 0.02],
        velocity: [0.1, 0.3, 0],
        jitter: [0.08, 0.06, 0.03],
        sway: 0.2,
        life: [1, 1.6],
        size: [0.045, 0.075],
      },
    ],
  },
  'bus-ride': {
    headroom: 0.3,
    props: [
      { build: bus.buildBus, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.97, animate: bus.rideBus },
      { build: bus.buildStrap, anchor: 'right', hold: 'upright', from: 0.2, to: 0.9, animate: bus.hangStrap },
      { build: buildPhone, anchor: 'left', hold: 'stick', offset: [0, 0.02, 0], from: 0.05, to: 0.94 },
    ],
    emitters: [
      {
        sprite: 'drop',
        colors: [FX.waterLight, FX.white],
        origin: 'head',
        at: [0.1, 0.2, 0.05],
        from: bus.BRAKE + 0.02,
        to: bus.BRAKE + 0.1,
        rate: 24,
        spread: [0.06, 0.02, 0.02],
        velocity: [0.16, 0.3, 0.03],
        jitter: [0.2, 0.1, 0.04],
        gravity: 1.3,
        life: [0.5, 0.8],
        size: [0.018, 0.032],
      },
    ],
  },
  'fighter-jet': {
    headroom: 0.24,
    props: [
      { build: jet.buildFighter, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.97, animate: jet.flyFighter },
      { build: jet.buildCloudBank, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.98, animate: jet.driftClouds },
      { build: jet.buildHelmet, anchor: 'head', hold: 'upright', from: 0.03, to: 0.95 },
      { build: jet.buildFlightStick, anchor: 'right', hold: 'stick', from: 0.3, to: 0.9 },
      { build: jet.buildThrottle, anchor: 'left', hold: 'stick', from: 0.08, to: 0.9 },
    ],
    emitters: [
      {
        // Air tearing past the wings.
        sprite: 'glow',
        colors: [FX.waterLight, FX.white],
        origin: 'floor',
        at: [0, 1.1, -0.3],
        from: 0.2,
        to: 0.9,
        rate: 16,
        spread: [0.75, 0.55, 0.1],
        clear: 0.34,
        velocity: [0, -0.1, 1.1],
        jitter: [0.05, 0.1, 0.3],
        life: [0.3, 0.6],
        size: [0.012, 0.03],
        glow: true,
      },
      smoke([-0.62, 0.8, -0.3], 0.44, 0.76, [-0.1, 0.02, -0.5], 22),
      smoke([0.62, 0.8, -0.3], 0.44, 0.76, [0.1, 0.02, -0.5], 22),
    ],
  },
} satisfies Record<string, ActionFx>
