import type { ActivityObject } from '../../../lib/activity-object'
import * as magic from '../props/models-magic'
import type { PropSpec } from '../props/prop-types'
import type { ArmPose } from '../vrm-body-rig'
import { ACTIVITY_POSES } from '../vrm-poses-activity'
import { HOLD_POSES } from './hold-poses'
import * as gadget from './models-gadgets'
import * as keepsake from './models-keepsakes'

type HeldSpec = Omit<PropSpec, 'from' | 'to'>

export interface ActivitySpec {
  pose: Partial<ArmPose>
  /** A second place the hands go to and `share` (0..1) of the way there, `t` seconds in. */
  toward?: { pose: Partial<ArmPose>; share: (t: number) => number }
  held: readonly HeldSpec[]
  /** What keeps the hold alive, `t` seconds in; added before the blend. */
  loop?: (pose: ArmPose, t: number) => void
}

const wave = (t: number, rate: number, phase = 0) => Math.sin(t * rate + phase)
/** 0 most of the time, a soft visit to 1 every `period` seconds. */
const visit = (period: number) => (t: number) => Math.max(0, wave(t, (Math.PI * 2) / period, -1.2)) ** 2
const tap = (t: number, rate: number) => Math.max(0, wave(t, rate)) ** 3

const sip = visit(5)
/** The rim tips toward her as it reaches the lips. */
const drinkFromMug: HeldSpec['animate'] = (mug, clock) => {
  keepsake.steamMug(mug, clock)
  mug.rotateX(-0.45 * sip(clock.time) ** 2)
}

const inRight = (build: HeldSpec['build'], extra: Partial<HeldSpec> = {}): HeldSpec => ({
  build,
  anchor: 'right',
  hold: 'stick',
  ...extra,
})
const between = (build: HeldSpec['build'], extra: Partial<HeldSpec> = {}): HeldSpec => ({
  build,
  anchor: 'mid',
  hold: 'upright',
  ...extra,
})

const reading = (build: HeldSpec['build']): ActivitySpec => ({
  pose: ACTIVITY_POSES.reading,
  held: [between(build, { offset: [0, -0.035, -0.045], tilt: [-0.95, 0, 0] })],
  loop: (pose, t) => {
    pose.headY += wave(t, 1.5) * 0.06
  },
})

const PAD: Partial<HeldSpec> = { anchor: 'left', hold: 'upright', offset: [-0.05, 0.05, 0.03], tilt: [-0.7, 0, 0] }

export const ACTIVITY_SPECS: Readonly<Record<ActivityObject, ActivitySpec>> = {
  magnifier: {
    pose: HOLD_POSES.lens,
    held: [inRight(gadget.buildMagnifier, { tilt: [0, 0.8, 0] })],
    // Sweeps along what she is reading, the head following the glass.
    loop: (pose, t) => {
      pose.rightLowerArmY += wave(t, 1.3) * 0.09
      pose.headY += wave(t, 1.3, -0.3) * 0.07
      pose.chestX += wave(t, 0.9) * 0.015
    },
  },
  album: reading(keepsake.buildAlbum),
  spellbook: reading(magic.buildBook),
  polaroid: {
    pose: HOLD_POSES.show,
    held: [inRight(keepsake.buildPolaroid, { hold: 'upright', offset: [0.02, 0, 0.012], tilt: [-0.1, -0.15, 0.1] })],
    loop: (pose, t) => {
      pose.rightHandZ += wave(t, 1.1) * 0.06
      pose.headZ += wave(t, 0.8) * 0.05
    },
  },
  camera: {
    pose: HOLD_POSES.look,
    held: [between(gadget.buildCamera, { offset: [0, 0.03, 0], animate: gadget.shootCamera })],
    loop: (pose, t) => {
      pose.spineZ += wave(t, 0.9) * 0.025
    },
  },
  binoculars: {
    pose: HOLD_POSES.look,
    held: [between(gadget.buildBinoculars, { offset: [0, 0.04, 0] })],
    // Leans from side to side to see around things: hands and head move as one, so the eyes stay at the lenses.
    loop: (pose, t) => {
      pose.spineZ += wave(t, 1.1) * 0.05
    },
  },
  clock: {
    pose: HOLD_POSES.palm,
    held: [inRight(gadget.buildClock, { hold: 'upright', animate: gadget.runClock })],
    loop: (pose, t) => {
      pose.headZ += wave(t, 1.6) * 0.04
    },
  },
  calculator: {
    pose: HOLD_POSES.pad,
    held: [{ build: gadget.buildCalculator, ...PAD } as HeldSpec],
    loop: (pose, t) => {
      pose.rightLowerArm += tap(t, 7) * 0.07
      pose.rightHandY += wave(t, 1.9) * 0.08
    },
  },
  die: {
    pose: HOLD_POSES.palm,
    held: [inRight(gadget.buildDie, { hold: 'upright', animate: gadget.tossDie })],
  },
  gamepad: {
    pose: ACTIVITY_POSES.focus,
    held: [between(magic.buildGamepad, { offset: [0, 0.01, 0.01], tilt: [0.5, 0, 0] })],
    loop: (pose, t) => {
      pose.leftGrip += wave(t, 5.3) * 0.06
      pose.rightGrip += wave(t, 6.1) * 0.06
      pose.spineZ += wave(t, 1.2) * 0.03
    },
  },
  popcorn: {
    pose: HOLD_POSES.snack,
    toward: { pose: HOLD_POSES.eat, share: visit(3.4) },
    held: [
      { build: keepsake.buildPopcorn, anchor: 'left', hold: 'upright', offset: [-0.05, 0.02, 0.03] },
      inRight(keepsake.buildKernel),
    ],
  },
  notepad: {
    pose: HOLD_POSES.pad,
    held: [
      {
        build: keepsake.buildNotepad,
        anchor: 'left',
        hold: 'upright',
        offset: [-0.07, 0.065, 0.02],
        tilt: [1.1, 0, 0],
      },
      inRight(keepsake.buildPencil),
    ],
    // Short strokes along a line that slowly travels, then back for the next one.
    loop: (pose, t) => {
      pose.rightHandY += wave(t, 9) * 0.05 + wave(t, 1.4) * 0.08
      pose.rightHandZ += wave(t, 11, 0.7) * 0.04
    },
  },
  remote: {
    pose: HOLD_POSES.aim,
    held: [inRight(gadget.buildRemote, { hold: 'upright', tilt: [1.3, Math.PI, 0] })],
    loop: (pose, t) => {
      pose.rightHandZ += tap(t, 3.1) * 0.1
      pose.rightGrip += tap(t, 3.1) * 0.12
    },
  },
  wrench: {
    pose: HOLD_POSES.show,
    held: [inRight(gadget.buildWrench, { tilt: [0, 0.8, 0] })],
    loop: (pose, t) => {
      pose.rightLowerArmX += wave(t, 3.4) * 0.16
    },
  },
  mug: {
    pose: HOLD_POSES.mug,
    toward: { pose: HOLD_POSES.sip, share: sip },
    held: [inRight(keepsake.buildMug, { hold: 'upright', offset: [0.03, 0, 0], animate: drinkFromMug })],
  },
  wand: {
    pose: HOLD_POSES.raise,
    held: [inRight(magic.buildWand)],
    loop: (pose, t) => {
      pose.rightHandZ += wave(t, 3.2) * 0.2
      pose.rightLowerArmY += wave(t, 3.2, -1.5) * 0.12
    },
  },
  megaphone: {
    pose: HOLD_POSES.mouth,
    held: [inRight(gadget.buildMegaphone, { hold: 'upright', offset: [0.02, -0.02, 0], tilt: [0, -0.5, 0] })],
    loop: (pose, t) => {
      pose.spineY += wave(t, 1.4) * 0.07
    },
  },
  duster: {
    pose: HOLD_POSES.raise,
    held: [inRight(keepsake.buildDuster)],
    loop: (pose, t) => {
      pose.rightLowerArmX += wave(t, 5) * 0.16
      pose.rightHandZ += wave(t, 5, -0.5) * 0.16
    },
  },
  box: {
    pose: HOLD_POSES.carry,
    held: [between(keepsake.buildBox, { offset: [0, 0.05, 0] })],
    loop: (pose, t) => {
      pose.spineZ += wave(t, 1.3) * 0.03
    },
  },
  microphone: { pose: HOLD_POSES.mouth, held: [inRight(magic.buildMicrophone)] },
  lightstick: {
    pose: HOLD_POSES.raise,
    held: [inRight(keepsake.buildLightstick)],
    loop: (pose, t) => {
      pose.rightLowerArmX += wave(t, 4.2) * 0.14
      pose.rightHandY += wave(t, 4.2, -0.4) * 0.12
      pose.headZ += wave(t, 2.1) * 0.05
    },
  },
}
