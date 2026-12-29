import { FX, PARTY_COLORS } from '../../../lib/fx-palette'
import * as house from './models-daily-chores'
import * as kitchen from './models-daily-kitchen'
import * as pane from './models-daily-window'
import type { ActionFx, EmitterSpec, Vec } from './prop-types'

const tune = (origin: EmitterSpec['origin'], at: Vec, from: number, to: number): EmitterSpec => ({
  sprite: 'note',
  colors: PARTY_COLORS,
  origin,
  at,
  from,
  to,
  rate: 3,
  spread: [0.06, 0.03, 0.02],
  velocity: [0.12, 0.24, 0.03],
  jitter: [0.1, 0.06, 0.03],
  sway: 0.15,
  life: [1, 1.6],
  size: [0.045, 0.075],
})

const steam = (origin: number, at: Vec, from: number, to: number, rate = 7): EmitterSpec => ({
  sprite: 'glow',
  colors: [FX.storm, FX.steelDeep],
  origin,
  at,
  from,
  to,
  rate,
  spread: [0.05, 0.004, 0.02],
  velocity: [0, 0.2, 0.02],
  jitter: [0.05, 0.06, 0.03],
  sway: 0.06,
  life: [0.6, 1.2],
  size: [0.04, 0.085],
  glow: true,
})

const dust = (at: Vec, from: number, to: number, velocity: Vec): EmitterSpec => ({
  sprite: 'puff',
  colors: [FX.creamShade, FX.crust],
  origin: 'stage',
  at,
  from,
  to,
  rate: 12,
  spread: [0.1, 0.01, 0.06],
  velocity,
  jitter: [0.12, 0.05, 0.08],
  drag: 1.6,
  life: [0.5, 1],
  size: [0.014, 0.036],
})

const suds = (origin: EmitterSpec['origin'], at: Vec, from: number, to: number): EmitterSpec => ({
  sprite: 'bubble',
  colors: [FX.white, FX.waterLight, FX.label],
  origin,
  at,
  from,
  to,
  rate: 9,
  spread: [0.12, 0.02, 0.05],
  velocity: [0, 0.2, 0.03],
  jitter: [0.14, 0.08, 0.05],
  sway: 0.2,
  life: [0.9, 1.9],
  size: [0.02, 0.055],
})

const shine = (origin: number, at: Vec, from: number, to: number, spread: Vec = [0.07, 0.07, 0.01]): EmitterSpec => ({
  sprite: 'gleam',
  colors: [FX.white, FX.lemon],
  origin,
  at,
  from,
  to,
  rate: 9,
  spread,
  velocity: [0, 0.02, 0.02],
  jitter: [0.02, 0.02, 0.01],
  life: [0.4, 0.8],
  size: [0.04, 0.09],
  glow: true,
})

export const DAILY_CHORE_FX = {
  sweep: {
    props: [
      { build: house.buildBroom, anchor: 'right', hold: 'across', from: 0.08, to: 0.92, animate: house.sweepFloor },
    ],
    emitters: [
      dust([0.2, 0.02, 0.5], 0.3, 0.72, [0.12, 0.14, 0.05]),
      dust([-0.1, 0.02, 0.5], 0.36, 0.72, [-0.12, 0.14, 0.05]),
      tune('mouth', [0.14, 0.1, 0], 0.3, 0.86),
    ],
  },
  vacuum: {
    props: [
      { build: house.buildVacuum, anchor: 'right', hold: 'upright', from: 0.05, to: 0.94, animate: house.pushVacuum },
    ],
    emitters: [
      {
        // Dirt on its way in: it closes on the nozzle instead of leaving it.
        ...dust([0.12, 0.03, 0.95], 0.24, 0.84, [-0.3, 0, -0.1]),
        sprite: 'paper',
        colors: [FX.crust, FX.wood, FX.seed],
        size: [0.008, 0.018],
        life: [0.25, 0.45],
        drag: 0,
        spin: 6,
      },
      tune('mouth', [0.14, 0.1, 0], 0.24, 0.86),
    ],
  },
  'wash-dishes': {
    props: [
      { build: kitchen.buildSink, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.96 },
      {
        build: kitchen.buildPlate,
        anchor: 'left',
        hold: 'upright',
        offset: [-0.075, 0.055, 0.045],
        tilt: [-0.12, 0, 0],
        from: 0.17,
        to: 0.94,
        animate: kitchen.cleanPlate,
      },
      { build: kitchen.buildSponge, anchor: 'right', hold: 'upright', from: 0.17, to: 0.9 },
    ],
    emitters: [
      suds('floor', [0, 1, 0.42], 0.16, 0.86),
      shine(1, [0, 0, 0.02], 0.7, 0.92),
      tune('mouth', [0.14, 0.1, 0], 0.3, 0.7),
    ],
  },
  ironing: {
    props: [
      { build: house.buildIroningBoard, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.96 },
      { build: house.buildIron, anchor: 'right', hold: 'upright', from: 0.16, to: 0.9, animate: house.restOnBoard },
    ],
    emitters: [steam(1, [0.02, -0.05, 0.03], 0.26, 0.86, 14)],
  },
  'hang-laundry': {
    headroom: 0.24,
    props: [
      {
        build: house.buildClothesLine,
        anchor: 'floor',
        hold: 'upright',
        from: 0.02,
        to: 0.96,
        animate: house.blowClothes,
      },
      {
        build: house.buildLaundryBasket,
        anchor: 'left',
        hold: 'upright',
        offset: [0.03, 0.05, 0.05],
        from: 0.05,
        to: 0.94,
      },
      {
        build: house.buildWetShirt,
        anchor: 'right',
        hold: 'upright',
        offset: [0, 0.03, 0.02],
        from: 0.12,
        to: house.PINNED,
      },
      {
        build: house.buildHungShirt,
        anchor: 'floor',
        hold: 'upright',
        from: house.PINNED - 0.03,
        to: 0.96,
        animate: house.hangShirt,
      },
    ],
    emitters: [
      {
        sprite: 'drop',
        colors: [FX.waterLight, FX.sky],
        origin: 'floor',
        at: [-0.36, 1.45, -0.08],
        from: house.PINNED,
        to: 0.9,
        rate: 6,
        spread: [0.09, 0.02, 0.01],
        velocity: [0, -0.1, 0],
        jitter: [0.02, 0.05, 0.02],
        gravity: 3,
        life: [0.6, 0.9],
        size: [0.014, 0.024],
      },
      tune('mouth', [0.14, 0.1, 0], 0.6, 0.88),
    ],
  },
  'clean-window': {
    headroom: 0.12,
    props: [
      { build: pane.buildWindow, anchor: 'floor', hold: 'upright', from: 0.02, to: 0.96, animate: pane.wipeWindow },
      {
        build: pane.buildSprayBottle,
        anchor: 'left',
        hold: 'stick',
        from: 0.05,
        to: 0.94,
        animate: pane.pullTrigger,
      },
      { build: pane.buildCloth, anchor: 'right', hold: 'upright', from: 0.08, to: 0.94 },
    ],
    emitters: [
      ...pane.SPRAYS.map(
        (at): EmitterSpec => ({
          sprite: 'drop',
          colors: [FX.waterLight, FX.sky, FX.white],
          origin: 1,
          at: pane.SPRAY_TIP,
          from: at,
          to: at + 0.01,
          burst: 22,
          spread: [0.005, 0.005, 0.005],
          velocity: [-0.55, 0.12, 0.42],
          jitter: [0.3, 0.26, 0.08],
          gravity: 0.7,
          life: [0.25, 0.45],
          size: [0.012, 0.024],
        }),
      ),
      shine(0, [-0.12, 1.42, 0.49], 0.56, 0.9, [0.26, 0.2, 0]),
    ],
  },
  pancake: {
    headroom: 0.1,
    props: [
      {
        build: kitchen.buildFryingPan,
        anchor: 'right',
        hold: 'upright',
        from: 0.05,
        to: 0.94,
        animate: kitchen.tossPan,
      },
      {
        build: kitchen.buildPancake,
        anchor: 'right',
        hold: 'upright',
        from: 0.07,
        to: 0.94,
        animate: kitchen.flipPancake,
      },
    ],
    emitters: [
      steam(0, [0, 0.03, 0.245], 0.14, 0.86, 6),
      { ...shine(0, [0, 0.03, 0.245], 0.6, 0.61), rate: 0, burst: 10, jitter: [0.3, 0.2, 0.2] },
    ],
  },
  'chop-veggies': {
    props: [
      {
        build: kitchen.buildChoppingBoard,
        anchor: 'floor',
        hold: 'upright',
        from: 0.02,
        to: 0.96,
        animate: kitchen.chopCarrot,
      },
      { build: kitchen.buildKnife, anchor: 'right', hold: 'stick', from: 0.05, to: 0.94 },
    ],
    emitters: [tune('mouth', [0.14, 0.1, 0], 0.26, 0.86)],
  },
} satisfies Record<string, ActionFx>
