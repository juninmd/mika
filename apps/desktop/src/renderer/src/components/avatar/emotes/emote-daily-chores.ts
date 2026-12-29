/** The housework, with a good mood. Arm angles are solved by IK: keep the nine of an arm together. */

import { CHOP, CHOP_FROM, CHOPS, FLIP } from '../props/models-daily-kitchen'
import { SPRAYS } from '../props/models-daily-window'
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const sweepOut = arms(
  [-0.87, -0.35, 0.46, -0.94, 0.42, 2.14, 0.12, 0.02, 0.18],
  [-0.69, -0.47, -1.39, 0.39, -0.62, -0.43, -0.15, -0.57, 0.3],
  { rightGrip: 0.9, leftGrip: 0.9, headX: 0.16, headY: 0.12, spineY: 0.08, spineZ: -0.03, chestX: 0.05 },
)
const sweepIn = arms(
  [-0.91, -0.3, 0.46, -0.94, 0.49, 1.99, 0.11, 0.01, 0.37],
  [-1.17, -0.37, -1.84, 0.55, -0.05, -0.52, -0.19, -0.28, 0.41],
  { rightGrip: 0.9, leftGrip: 0.9, headX: 0.16, headY: -0.12, spineY: -0.08, spineZ: -0.07, chestX: 0.05 },
)
const sweepRest = arms(
  [-0.83, -0.43, 0.27, -1.07, 0.4, 2.09, 0.02, -0.21, 0.22],
  [-1.02, -0.36, -1.65, 0.22, -0.24, -0.91, 0.07, -0.47, 0.57],
  { rightGrip: 0.9, leftGrip: 0.9, headX: 0, headZ: -0.12, spineZ: -0.08 },
)
const vacuumOut = arms(
  [-0.73, 0.35, 0.62, -0.46, 0.17, 1.31, -0.19, -0.14, -0.5],
  [-0.7, 0.39, -0.14, 0.32, -0.5, -1.69, 0.02, -0.57, 0.32],
  { rightGrip: 0.9, leftGrip: 0.3, headX: 0.16, chestX: 0.07, spineY: 0.1, spineZ: -0.04 },
)
const vacuumBack = arms(
  [-0.47, -0.12, 0.26, -0.33, 0.35, 1.56, -0.01, 0, -0.18],
  [-0.72, 0.54, 0.01, 0.35, -0.53, -1.76, 0.03, -0.55, 0.39],
  { rightGrip: 0.9, leftGrip: 0.3, headX: 0.1, headZ: -0.08, spineY: -0.08, spineZ: -0.08 },
)
const dishScrub = arms(
  [-1.18, 0.26, 1.49, -0.25, 0.37, 0.52, 0.04, 0.57, 0.89],
  [-0.63, 0.72, -0.9, -0.87, -1.37, -1.64, -0.03, -0.44, 0.25],
  { rightGrip: 0.3, leftGrip: 0.35, headX: 0.2, headY: 0.08, chestX: 0.03, spineZ: -0.05 },
)
const dishShine = arms(
  [-0.37, -0.24, 0.63, -1.02, 0.57, 1.46, 0.16, 0.24, 0.29],
  [-0.85, 0.36, -0.81, -0.9, -1.73, -1.05, -0.33, -0.45, 0.11],
  { rightGrip: 0.3, leftGrip: 0.35, headX: -0.02, headY: 0.14, headZ: 0.12, spineZ: -0.06 },
)
const ironRight = arms(
  [-0.48, 0.6, 0.92, 0.7, 0.28, -0.18, 0.14, 0.18, -0.56],
  [0.24, -0.77, -0.4, 0.63, -0.5, 0.43, -0.07, -0.23, 0.63],
  { rightGrip: 0.85, leftGrip: 0.05, headX: 0.22, headY: -0.12, chestX: 0.06, spineZ: -0.09, spineY: -0.05 },
)
const ironLeft = arms(
  [-0.67, 1.03, 1.35, 0.79, 0.5, -0.44, 0.05, -0.48, -0.46],
  [0.24, -0.77, -0.4, 0.63, -0.5, 0.43, -0.07, -0.23, 0.63],
  { rightGrip: 0.85, leftGrip: 0.05, headX: 0.22, headY: 0.08, chestX: 0.07, spineZ: -0.03, spineY: 0.08 },
)
const hangLift = arms(
  [0.69, 1.11, 0.49, 0.19, 0.29, -1.74, 0, 0.01, -1],
  [-0.29, 0.54, -0.73, -0.76, -0.3, -1.25, 0.03, -0.18, -0.54],
  { rightGrip: 0.7, leftGrip: 0.4, headX: 0.12, headY: -0.1, spineZ: -0.06 },
)
const hangPin = arms(
  [-0.28, 0.48, -0.26, -0.17, 0.55, -1.08, -0.36, 0.14, -0.09],
  [-0.29, 0.54, -0.73, -0.76, -0.3, -1.25, 0.03, -0.18, -0.54],
  { rightGrip: 0.7, leftGrip: 0.4, headX: -0.18, headY: -0.3, chestX: -0.05, spineZ: -0.01 },
)
const hangProud = arms(
  [1.02, 0.02, 0.46, 0.96, 1.74, -0.87, -0.59, 0.56, -0.45],
  [-0.29, 0.54, -0.73, -0.76, -0.3, -1.25, 0.03, -0.18, -0.54],
  { rightGrip: 0.3, leftGrip: 0.4, headX: -0.04, headZ: -0.12, spineZ: -0.08 },
)
const glassSpray = arms(
  [-0.47, -0.41, 0.73, -0.73, 0.79, 1.28, 0.06, 0.4, 0.22],
  [-1.05, -0.12, -0.53, -1.1, -0.37, -1.49, -0.04, 0.47, 0],
  { rightGrip: 0.35, leftGrip: 0.8, headX: 0.02, headZ: 0.08, spineZ: -0.06 },
)
const glassHigh = arms(
  [-0.91, 0.68, 0.18, -0.63, 0.9, 0.52, 0.62, -0.01, -0.78],
  [-0.45, 0.39, -0.61, -0.82, -0.6, -1.46, 0.13, -0.25, -0.24],
  { rightGrip: 0.1, leftGrip: 0.8, headX: -0.08, headY: -0.1, chestX: 0.04, spineZ: -0.05 },
)
const glassLow = arms(
  [-0.61, 0.99, 0.47, -0.27, 1.08, 0.27, 0.9, -0.36, -1],
  [-0.45, 0.39, -0.61, -0.82, -0.6, -1.46, 0.13, -0.25, -0.24],
  { rightGrip: 0.1, leftGrip: 0.8, headX: 0.02, headY: 0.06, chestX: 0.06, spineZ: -0.05 },
)
const panHold = arms(
  [-0.64, 0.47, 0.27, -0.29, 0.04, 1.29, 0.02, -0.57, 0.44],
  [-0.84, 0.53, 0.01, 0.43, -0.57, -1.72, -0.02, -0.5, 0.34],
  { rightGrip: 0.9, leftGrip: 0.3, headX: 0.16, headY: -0.06, spineZ: -0.05 },
)
const panDip = arms(
  [-0.56, 0.55, 0.38, -0.25, 0.06, 1.1, 0.02, -0.57, 0.44],
  [-0.83, 0.51, 0, 0.44, -0.56, -1.72, -0.01, -0.55, 0.35],
  { rightGrip: 0.9, leftGrip: 0.3, headX: 0.18, chestX: 0.05, spineZ: -0.05 },
)
const panFlip = arms(
  [-0.76, 0.4, 0.01, -0.45, -0.02, 1.55, -0.03, -0.57, 0.46],
  [-0.84, 0.53, 0.02, 0.43, -0.56, -1.72, -0.02, -0.48, 0.34],
  { rightGrip: 0.9, leftGrip: 0.3, headX: -0.16, chestX: -0.05, spineZ: -0.05 },
)
const chopUp = arms(
  [-0.86, 0.71, 0.55, -0.49, -0.54, 1.59, -0.01, -0.57, -0.87],
  [-0.06, -1.11, -0.51, 0.9, -0.18, 0.16, -0.03, -0.57, 0.85],
  { rightGrip: 0.95, leftGrip: 0.55, headX: 0.24, headY: 0.05, chestX: 0.06, spineZ: -0.05 },
)
const chopDown = arms(
  [-0.78, 0.9, 0.72, -0.58, -0.52, 1.17, -0.1, -0.57, -0.73],
  [-0.06, -1.11, -0.51, 0.9, -0.18, 0.16, -0.03, -0.57, 0.85],
  { rightGrip: 0.95, leftGrip: 0.55, headX: 0.24, headY: 0.05, chestX: 0.06, spineZ: -0.05 },
)

/** Work with a tune in her head: hips and knees on the beat. */
const humming =
  (beats: number) =>
  (pose: ArmPose, progress: number, amount: number): void => {
    const beat = progress * Math.PI * beats
    pose.spineZ += Math.sin(beat) * 0.03 * amount
    pose.headZ -= Math.sin(beat) * 0.045 * amount
    kneeBob(pose, hop(beat) * 0.6 * amount)
  }
const sweepTune = humming(6)

function vacuumTune(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 14
  pose.spineZ += Math.sin(beat) * 0.045 * amount
  pose.headX += hop(beat) * 0.07 * amount
  kneeBob(pose, hop(beat) * amount)
}

function scrubPlate(pose: ArmPose, progress: number, amount: number): void {
  const rub = during(progress, 0.22, 0.62) * amount
  const turn = progress * Math.PI * 30
  pose.rightLowerArmY += Math.sin(turn) * 0.09 * rub
  pose.rightLowerArmX += Math.cos(turn) * 0.09 * rub
  sweepTune(pose, progress, amount)
}

/** Her weight goes into every pass of the iron. */
function press(pose: ArmPose, progress: number, amount: number): void {
  pose.chestX += hop(progress * Math.PI * 8) * 0.03 * amount
  pose.headZ += Math.sin(progress * Math.PI * 4) * 0.03 * amount
}

/** On her toes to reach the line. */
function reachLine(pose: ArmPose, progress: number, amount: number): void {
  pose.hipsY += bell((progress - 0.38) / 0.26) * 0.012 * amount
  pose.rightGrip -= bell((progress - 0.55) / 0.08) * 0.3 * amount
  pose.spineZ += Math.sin(progress * Math.PI * 3) * 0.015 * amount
}

/** Two pulls on the trigger, then small circles all over the glass. */
function wipe(pose: ArmPose, progress: number, amount: number): void {
  pose.leftGrip += SPRAYS.reduce((sum, at) => sum + bell((progress - at + 0.025) / 0.05), 0) * 0.2 * amount
  const rub = during(progress, 0.44, 0.82) * amount
  const turn = progress * Math.PI * 24
  pose.rightLowerArmY += Math.sin(turn) * 0.12 * rub
  pose.rightLowerArmX += Math.cos(turn) * 0.1 * rub
  kneeBob(pose, hop(turn / 4) * 0.5 * rub)
}

/** Follows the pancake with her whole head: up, up… and down into the pan. */
function followFlip(pose: ArmPose, progress: number, amount: number): void {
  const air = bell((progress - FLIP.up) / (FLIP.down - FLIP.up))
  pose.headX -= air * 0.16 * amount
  kneeBob(pose, (bell((progress - FLIP.up + 0.09) / 0.12) + bell((progress - FLIP.down + 0.03) / 0.1)) * amount)
  pose.rightLowerArmY += Math.sin(progress * Math.PI * 30) * 0.03 * during(progress, 0.16, 0.36) * amount
  pose.spineZ += Math.sin(progress * Math.PI * 5) * 0.02 * amount
}

/** `CHOPS` cuts, one every `CHOP`. */
const chopping = Array.from({ length: CHOPS }, (_, i): [number, typeof chopUp][] => [
  [CHOP_FROM + i * CHOP, chopUp],
  [CHOP_FROM + (i + 0.5) * CHOP, chopDown],
]).flat()

export const DAILY_CHORE_EMOTES = {
  sweep: {
    seconds: 6.8,
    track: [
      [0.28, sweepOut],
      [0.38, sweepIn],
      [0.47, sweepOut],
      [0.56, sweepIn],
      [0.65, sweepOut],
      [0.77, sweepRest],
    ],
    life: sweepTune,
  },
  vacuum: {
    seconds: 6.6,
    track: [
      [0.28, vacuumOut],
      [0.38, vacuumBack],
      [0.48, vacuumOut],
      [0.58, vacuumBack],
      [0.68, vacuumOut],
      [0.78, vacuumBack],
    ],
    life: vacuumTune,
  },
  'wash-dishes': {
    seconds: 6.6,
    track: [
      [0.24, dishScrub],
      [0.6, dishScrub],
      [0.71, dishShine],
    ],
    life: scrubPlate,
  },
  ironing: {
    seconds: 6.8,
    track: [
      [0.28, ironRight],
      [0.4, ironLeft],
      [0.52, ironRight],
      [0.64, ironLeft],
      [0.76, ironRight],
    ],
    life: press,
  },
  'hang-laundry': {
    seconds: 6.8,
    track: [
      [0.25, hangLift],
      [0.31, hangLift],
      [0.46, hangPin],
      [0.59, hangPin],
      [0.73, hangProud],
    ],
    life: reachLine,
  },
  'clean-window': {
    seconds: 6.8,
    track: [
      [0.23, glassSpray],
      [0.4, glassSpray],
      [0.49, glassHigh],
      [0.58, glassLow],
      [0.67, glassHigh],
      [0.77, glassLow],
    ],
    life: wipe,
  },
  // A dip, a flick, and she waits for it under the pan.
  pancake: {
    seconds: 6.4,
    track: [
      [0.23, panHold],
      [0.31, panHold],
      [0.36, panDip],
      [FLIP.up + 0.01, panFlip],
      [0.52, panHold],
      [FLIP.down, panHold],
      [FLIP.down + 0.03, panDip],
      [0.7, panHold],
    ],
    life: followFlip,
  },
  'chop-veggies': { seconds: 6.6, track: [...chopping, [0.74, chopUp]], life: humming(8) },
} satisfies Record<string, EmoteMove>
