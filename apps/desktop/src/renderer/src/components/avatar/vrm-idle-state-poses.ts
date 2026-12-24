import type { ArmPose } from './vrm-body-rig'

/** The held poses of `vrm-idle-states.ts` and what keeps each one moving. */
export const IDLE_STATES = [
  'hands-behind-back',
  'arms-crossed',
  'hand-on-hip',
  'check-nails',
  'humming-sway',
  'stretch-up',
  'check-phone',
  'lean-side',
  'heel-rock',
  'drowsy',
] as const
export type IdleState = (typeof IDLE_STATES)[number]

type Loop = (o: ArmPose, t: number) => void

export interface StateSpec {
  pose: Partial<ArmPose>
  /** Seconds held before easing out, drawn uniformly in [min, max]. */
  hold: readonly [number, number]
  /** Relative odds in the pick. */
  odds: number
  /** Motion over the hold, `t` seconds in; added before the blend weight scales everything. */
  loop?: Loop
}

const wave = (t: number, rate: number, phase = 0) => Math.sin(t * rate + phase)

export const SPECS: Readonly<Record<IdleState, StateSpec>> = {
  'hands-behind-back': {
    pose: {
      leftUpperArm: -1.3,
      rightUpperArm: 1.32,
      leftUpperArmX: 0.42,
      rightUpperArmX: 0.42,
      leftLowerArm: -0.55,
      rightLowerArm: 0.55,
      leftLowerArmY: 1.25,
      rightLowerArmY: -1.25,
      leftGrip: 0.45,
      rightGrip: 0.45,
      chestX: -0.05,
      headZ: 0.1,
    },
    hold: [8, 16],
    odds: 1.2,
    loop: (o, t) => {
      o.spineZ += wave(t, 0.9) * 0.03
      o.headZ += wave(t, 0.9, -0.6) * 0.04
    },
  },
  'arms-crossed': {
    pose: {
      leftUpperArmX: -0.62,
      leftUpperArmY: -0.5,
      leftLowerArmX: 0.85,
      leftLowerArmY: -1.38,
      leftLowerArm: 0.01,
      leftHandX: -0.37,
      leftHandY: -0.34,
      leftHandZ: -0.38,
      rightUpperArmX: -0.65,
      rightUpperArmY: 0.41,
      rightUpperArm: 1.54,
      rightLowerArmX: 0.73,
      rightLowerArmY: 1.43,
      rightLowerArm: -0.02,
      rightHandX: -0.39,
      rightHandY: 0.24,
      rightHandZ: 0.61,
      leftGrip: 0.4,
      rightGrip: 0.35,
      chestX: -0.03,
      headZ: -0.08,
      spineZ: -0.05,
    },
    hold: [8, 18],
    odds: 1.1,
    loop: (o, t) => {
      o.headY += wave(t, 0.35) * 0.1
    },
  },
  'hand-on-hip': {
    pose: {
      rightUpperArm: 0.72,
      rightUpperArmX: 0.3,
      rightLowerArm: 1.55,
      rightLowerArmY: -0.4,
      rightHandZ: 0.45,
      rightGrip: 0.7,
      spineZ: -0.2,
      headZ: 0.12,
      chestX: -0.03,
    },
    hold: [7, 14],
    odds: 1,
    loop: (o, t) => {
      o.headY += wave(t, 0.5) * 0.06
    },
  },
  'check-nails': {
    pose: {
      leftUpperArmX: -0.42,
      leftUpperArmY: -0.47,
      leftUpperArm: -1.27,
      leftLowerArmX: 0.79,
      leftLowerArmY: -1.39,
      leftLowerArm: 0,
      leftHandX: -0.75,
      leftHandY: -0.25,
      leftHandZ: -0.52,
      rightUpperArmX: -0.4,
      rightUpperArmY: 0.05,
      rightUpperArm: 1.61,
      rightLowerArmX: 0.34,
      rightLowerArmY: 1.86,
      rightLowerArm: -0.5,
      rightHandX: -0.81,
      rightHandY: -0.51,
      rightHandZ: 0.59,
      leftGrip: 0.4,
      rightGrip: 0.5,
      headX: 0.16,
      headY: -0.12,
      headZ: -0.05,
    },
    hold: [6, 11],
    odds: 0.8,
    loop: (o, t) => {
      // Turns the hand to catch the light, then back.
      o.rightHandZ += wave(t, 0.8) * 0.3
      o.rightLowerArmY += wave(t, 0.8, 0.4) * 0.15
    },
  },
  'humming-sway': {
    pose: { leftGrip: 0.35, rightGrip: 0.35, headX: -0.04 },
    hold: [8, 16],
    odds: 1,
    loop: (o, t) => {
      o.spineZ += wave(t, 1.9) * 0.06
      o.headZ += wave(t, 1.9, -0.7) * 0.1
      o.leftUpperArm -= wave(t, 1.9) * 0.05
      o.rightUpperArm -= wave(t, 1.9) * 0.05
    },
  },
  'stretch-up': {
    pose: {
      leftUpperArm: 1.2,
      rightUpperArm: -1.2,
      leftLowerArm: 0.55,
      rightLowerArm: -0.55,
      leftUpperArmX: -0.25,
      rightUpperArmX: -0.25,
      leftHandX: 0.6,
      rightHandX: 0.6,
      leftGrip: 0.2,
      rightGrip: 0.2,
      chestX: -0.1,
      headX: -0.14,
    },
    hold: [6, 9],
    odds: 0.7,
    loop: (o, t) => {
      o.spineZ += wave(t, 0.7) * 0.1
      o.headZ -= wave(t, 0.7) * 0.05
    },
  },
  'check-phone': {
    pose: {
      leftUpperArmX: -0.43,
      leftUpperArmY: -0.48,
      leftUpperArm: -1.28,
      leftLowerArmX: 0.8,
      leftLowerArmY: -1.34,
      leftLowerArm: -0.01,
      leftHandX: -0.76,
      leftHandY: -0.29,
      leftHandZ: -0.52,
      leftGrip: 0.45,
      rightUpperArmY: 0.08,
      rightUpperArm: 1.61,
      rightLowerArmX: 0.48,
      rightLowerArmY: 1.62,
      rightLowerArm: -0.47,
      rightHandX: -0.81,
      rightHandY: 0.1,
      rightHandZ: 0.61,
      rightGrip: 0.55,
      headX: 0.28,
      chestX: 0.05,
    },
    hold: [8, 18],
    odds: 1,
    loop: (o, t) => {
      // A scroll now and then, and the odd glance up from the screen.
      o.rightHandZ += Math.max(0, wave(t, 2.6)) ** 3 * 0.12
      o.headX -= Math.max(0, wave(t, 0.45, -1.4)) ** 6 * 0.25
    },
  },
  'lean-side': {
    pose: {
      spineZ: -0.22,
      chestX: -0.02,
      headZ: 0.16,
      leftUpperArm: -1.38,
      rightUpperArm: 1.3,
      rightUpperArmX: 0.1,
      rightLowerArmY: 0.1,
    },
    hold: [7, 14],
    odds: 0.9,
    loop: (o, t) => {
      o.headY += wave(t, 0.4) * 0.07
    },
  },
  'heel-rock': {
    pose: {
      leftUpperArm: -1.3,
      rightUpperArm: 1.32,
      leftUpperArmX: 0.4,
      rightUpperArmX: 0.4,
      leftLowerArm: -0.55,
      rightLowerArm: 0.55,
      leftLowerArmY: 1.25,
      rightLowerArmY: -1.25,
      headZ: 0.06,
    },
    hold: [7, 12],
    odds: 0.7,
    // Unhurried, heel to toe, shoulders answering: waiting for someone, not hopping.
    loop: (o, t) => {
      o.chestX += wave(t, 1.3) * 0.025
      o.headX -= wave(t, 1.3, -0.5) * 0.03
      o.headZ += wave(t, 0.65) * 0.05
      o.spineZ += wave(t, 0.65, 0.4) * 0.035
    },
  },
  drowsy: {
    pose: {
      leftUpperArm: -1.42,
      rightUpperArm: 1.44,
      leftLowerArm: -0.05,
      rightLowerArm: 0.05,
      leftGrip: 0.15,
      rightGrip: 0.15,
      headX: 0.2,
      chestX: 0.07,
      headZ: 0.1,
    },
    hold: [10, 20],
    // Only late at night: `BAND_ODDS` zeroes it the rest of the day.
    odds: 1,
    loop: (o, t) => {
      // Nods off, catches herself.
      o.headX += Math.max(0, wave(t, 0.6)) ** 4 * 0.2
    },
  },
}
