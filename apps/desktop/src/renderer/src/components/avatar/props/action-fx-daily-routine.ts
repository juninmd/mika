import { FX } from '../../../lib/fx-palette'
import * as bed from './models-daily-bed'
import * as kitchen from './models-daily-fridge'
import * as study from './models-daily-study'
import { buildSun } from './models-daily-weather'
import type { ActionFx, EmitterSpec, PropSpec, Vec } from './prop-types'

/** What stands on the floor of the scene. */
const onFloor = (
  build: PropSpec['build'],
  offset: Vec,
  from: number,
  to: number,
  animate?: PropSpec['animate'],
): PropSpec => ({ build, anchor: 'floor', hold: 'upright', offset, from, to, animate })
/** Under her once she is down: sitting takes her hips this far back. */
const SEAT: Vec = [0, 0, -0.3]

const zeds = (from: number, to: number): EmitterSpec => ({
  sprite: 'zed',
  colors: [FX.waterLight, FX.white, FX.lemon],
  origin: 'head',
  at: [0.13, 0.17, 0.08],
  from,
  to,
  rate: 1.5,
  spread: [0.01, 0.01, 0.01],
  velocity: [0.09, 0.16, 0],
  jitter: [0.02, 0.02, 0.01],
  sway: 0.18,
  life: [1.5, 2],
  size: [0.045, 0.085],
})
const gleams = (
  origin: EmitterSpec['origin'],
  at: Vec,
  from: number,
  to: number,
  reach: Vec,
  rate = 13,
): EmitterSpec => ({
  sprite: 'gleam',
  colors: [FX.white, FX.lemon],
  origin,
  at,
  from,
  to,
  rate,
  spread: reach,
  velocity: [0, 0.05, 0],
  jitter: [0.03, 0.03, 0.01],
  life: [0.4, 0.8],
  size: [0.035, 0.075],
  glow: true,
})

export const DAILY_ROUTINE_FX = {
  'wake-up': {
    headroom: 0.36,
    props: [
      onFloor(bed.buildBed, [0, 0, 0], 0.02, 0.97),
      onFloor(bed.buildFootboard, [0, 0, 0], 0.02, 0.97),
      onFloor(bed.buildBlanket, [0, 0, 0], 0.03, 0.96, bed.throwOff),
      onFloor(buildSun, [0.36, 1.99, -0.4], 0.24, 0.96, bed.rise),
    ],
    emitters: [
      zeds(0.14, 0.33),
      gleams('floor', [0.38, 1.9, -0.3], 0.46, 0.9, [0.16, 0.12, 0.01], 9),
      {
        sprite: 'note',
        colors: [FX.lemon, FX.sky, FX.mint],
        origin: 'floor',
        at: [-0.36, 1.86, -0.1],
        from: 0.42,
        to: 0.9,
        rate: 2.6,
        spread: [0.06, 0.04, 0.01],
        velocity: [0.06, 0.12, 0],
        jitter: [0.05, 0.05, 0.02],
        sway: 0.2,
        life: [0.9, 1.5],
        size: [0.04, 0.065],
      },
    ],
  },
  bedtime: {
    headroom: 0.36,
    props: [
      onFloor(bed.buildBed, [0, 0, 0], 0.02, 0.98),
      onFloor(bed.buildFootboard, [0, 0, 0], 0.02, 0.98),
      onFloor(bed.buildBlanket, [0, 0, 0], 0.04, 0.98, bed.tuckIn),
      onFloor(bed.buildMoon, [0.38, 1.94, -0.2], 0.3, 0.98, bed.twinkle),
    ],
    emitters: [zeds(0.5, 0.9), gleams('floor', [0, 1.95, -0.3], 0.4, 0.92, [0.5, 0.12, 0.01], 5)],
  },
  nap: {
    seat: true,
    props: [
      onFloor(study.buildArmchair, SEAT, 0.01, 0.99),
      onFloor(study.buildLapBlanket, SEAT, 0.27, 0.8),
      onFloor(study.buildNovel, [0.35, 0, -0.3], 0.03, 0.97, study.slideOff),
    ],
    emitters: [
      zeds(0.28, 0.42),
      zeds(0.64, 0.86),
      {
        sprite: 'star',
        colors: [FX.lemon, FX.orange],
        origin: 'floor',
        at: [0.46, 0.06, -0.1],
        from: study.BOOK_LANDS,
        to: study.BOOK_LANDS + 0.02,
        burst: 8,
        spread: [0.06, 0.01, 0.04],
        velocity: [0, 0.4, 0.05],
        jitter: [0.35, 0.15, 0.05],
        gravity: 0.9,
        spin: 3,
        life: [0.5, 0.9],
        size: [0.03, 0.05],
      },
    ],
  },
  'water-glass': {
    props: [
      { build: kitchen.buildJug, anchor: 'right', hold: 'stick', from: 0.05, to: 0.52, animate: kitchen.emptyJug },
      {
        build: kitchen.buildGlass,
        anchor: 'left',
        hold: 'stick',
        straw: kitchen.GLASS_RIM,
        from: 0.05,
        to: 0.94,
        animate: kitchen.fillGlass,
      },
    ],
    emitters: [
      {
        sprite: 'drop',
        colors: [FX.waterLight, FX.sky],
        origin: 1,
        at: [0, 0.055, 0],
        from: kitchen.POUR.from + 0.02,
        to: kitchen.POUR.to,
        rate: 14,
        spread: [0.012, 0.005, 0.012],
        velocity: [0, 0.22, 0.02],
        jitter: [0.16, 0.08, 0.05],
        gravity: 1.3,
        life: [0.25, 0.45],
        size: [0.009, 0.017],
      },
      gleams('head', [0, 0.08, 0], 0.7, 0.86, [0.24, 0.16, 0.04]),
    ],
  },
  study: {
    seat: true,
    props: [
      onFloor(study.buildStudyDesk, SEAT, 0.01, 0.99, study.takeNotes),
      { build: study.buildPencil, anchor: 'right', hold: 'stick', from: 0.12, to: 0.92 },
      onFloor(study.buildBulb, [0.02, 1.47, -0.28], study.IDEA_AT, 0.8, study.lightUp),
    ],
    emitters: [
      gleams('floor', [0.02, 1.48, -0.25], study.IDEA_AT, 0.76, [0.14, 0.1, 0.01], 16),
      ...[-1, 1].map(
        (side): EmitterSpec => ({
          sprite: 'bubble',
          colors: [FX.waterLight, FX.white],
          origin: 'head',
          at: [side * 0.15, 0.2, 0],
          from: 0.5,
          to: 0.61,
          rate: 4,
          spread: [0.02, 0.02, 0.01],
          velocity: [side * 0.05, 0.14, 0],
          jitter: [0.03, 0.03, 0.01],
          life: [0.6, 1],
          size: [0.02, 0.045],
        }),
      ),
    ],
  },
  'open-fridge': {
    headroom: 0.34,
    props: [
      onFloor(kitchen.buildFridge, kitchen.FRIDGE_AT, 0.02, 0.97, kitchen.openFridge),
      {
        build: kitchen.buildPudding,
        anchor: 'right',
        hold: 'upright',
        offset: [0, 0.02, 0],
        from: 0.58,
        to: 0.95,
        animate: kitchen.jiggle,
      },
    ],
    emitters: [
      {
        // Cold air rolls out and sinks.
        sprite: 'puff',
        colors: [FX.snowShade, FX.waterLight],
        origin: 'floor',
        at: [-0.5, 0.75, 0.2],
        from: 0.31,
        to: 0.68,
        rate: 20,
        spread: [0.18, 0.5, 0.02],
        velocity: [0.04, -0.16, 0.14],
        jitter: [0.08, 0.05, 0.05],
        drag: 0.8,
        life: [0.8, 1.4],
        size: [0.04, 0.085],
      },
      gleams(1, [0, 0.06, 0], 0.62, 0.88, [0.12, 0.1, 0.03], 12),
      {
        sprite: 'heart',
        colors: [FX.pink, FX.rose],
        origin: 'head',
        at: [0.17, 0.1, 0.02],
        from: 0.66,
        to: 0.88,
        rate: 5,
        spread: [0.05, 0.03, 0.02],
        velocity: [0.07, 0.2, 0.02],
        jitter: [0.06, 0.05, 0.02],
        sway: 0.12,
        life: [0.8, 1.3],
        size: [0.028, 0.05],
      },
    ],
  },
} satisfies Record<string, ActionFx>
