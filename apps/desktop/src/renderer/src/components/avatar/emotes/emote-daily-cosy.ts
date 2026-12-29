/** Body and soul: water, some exercise, paint, the cat and the wool. Arm angles are solved by IK. */
import { JUMP } from '../props/models-daily-body'
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { DAILY_SICK_EMOTES } from './emote-daily-sick'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const waterShow = arms(
  [-0.95, -0.32, 0.3, -1.02, 0.39, 1.9, 0.03, -0.31, 0.12],
  [-0.77, 0.51, -0.02, 0.37, -0.57, -1.74, -0.02, -0.51, 0.36],
  { rightGrip: 0.6, leftGrip: 0.3, headZ: -0.07, spineZ: -0.06 },
)
const waterSip = arms(
  [-1.07, 0.39, -0.06, -1.1, 0, 2, 0.32, 0.08, -0.06],
  [-0.77, 0.52, -0.02, 0.37, -0.56, -1.72, -0.02, -0.48, 0.34],
  { rightGrip: 0.6, leftGrip: 0.3, headX: -0.2, chestX: -0.06, spineZ: -0.05 },
)
const waterAah = arms(
  [-1.02, -0.18, -0.08, -1.1, 0.07, 1.74, -0.07, -0.4, 0.25],
  [-0.77, 0.5, 0, 0.36, -0.56, -1.76, -0.01, -0.49, 0.38],
  { rightGrip: 0.6, leftGrip: 0.3, headX: -0.03, headZ: -0.13, chestX: -0.05, spineZ: -0.08 },
)
const curlRight = arms(
  [-0.9, -0.35, 0.74, -1.1, -0.01, 1.83, -0.54, 0.09, 0.8],
  [-0.34, 0.53, -0.7, -0.58, 0.32, -1.11, -0.41, -0.14, 0.36],
  { rightGrip: 1, leftGrip: 1, headY: -0.1, headX: 0.04, spineZ: -0.07 },
)
const curlLeft = arms(
  [-0.34, -0.53, 0.7, -0.58, -0.32, 1.11, -0.41, 0.14, -0.36],
  [-0.92, 0.41, -0.7, -1.1, 0.01, -1.65, -0.61, 0.11, -0.95],
  { rightGrip: 1, leftGrip: 1, headY: 0.1, headX: 0.04, spineZ: -0.01 },
)
const curlBoth = arms(
  [-1.06, -0.3, 0.17, -1.1, -0.04, 1.87, -0.9, 0.06, 0.84],
  [-1.06, 0.3, -0.17, -1.1, 0.04, -1.87, -0.9, -0.06, -0.84],
  { rightGrip: 1, leftGrip: 1, headX: -0.04, chestX: -0.07, spineZ: -0.04, leftShoulder: 0.05, rightShoulder: 0.05 },
)
const ropeHold = arms(
  [-0.97, -0.41, 0.13, -0.39, -0.77, 1.27, -0.24, -0.16, -0.69],
  [-0.99, 0.07, -0.29, -0.71, 0.94, -0.48, -0.21, 0.31, 0.35],
  { rightGrip: 0.95, leftGrip: 0.95, headX: -0.02, spineZ: -0.04 },
)
const paintHigh = arms(
  [0.95, -0.44, -0.39, 0.11, -0.76, -1.88, 0.59, 0.02, -1],
  [-0.79, 0.56, -0.65, -0.35, 0.65, -1.53, 0, 0.12, -0.2],
  { rightGrip: 0.75, leftGrip: 0.12, headX: 0, headY: -0.32, headZ: 0.05, spineY: 0.05, spineZ: -0.05 },
)
const paintLow = arms(
  [1.16, 0.09, -0.51, 0.88, -0.32, -1.5, 0.91, 0.07, -1],
  [-0.79, 0.56, -0.65, -0.35, 0.65, -1.53, 0, 0.12, -0.2],
  { rightGrip: 0.75, leftGrip: 0.12, headX: 0.1, headY: -0.32, headZ: 0.05, spineY: 0.05, spineZ: -0.05 },
)
const paintAdmire = arms(
  [0.79, 0.74, 0.56, 0.7, 1.05, -1.92, -0.89, -0.31, 0.18],
  [-0.79, 0.56, -0.65, -0.35, 0.65, -1.53, 0, 0.12, -0.2],
  { rightGrip: 0.75, leftGrip: 0.12, headX: -0.02, headY: -0.2, headZ: -0.14, spineZ: -0.07 },
)
const catHead = arms(
  [1.13, 0.86, -0.52, 0.6, 1.14, -1.96, -0.12, 0.17, 0.37],
  [-0.89, 0.15, -1.29, -0.06, 0.23, -0.86, -0.07, 0.17, -0.79],
  { rightGrip: 0.12, leftGrip: 0.3, headX: 0.22, headY: 0.02, headZ: 0.08, spineZ: -0.05 },
)
const catBack = arms(
  [1.11, 1.2, -0.99, 0.71, 1.12, -1.38, -0.14, -0.15, 0.03],
  [-0.89, 0.15, -1.29, -0.06, 0.23, -0.86, -0.07, 0.17, -0.79],
  { rightGrip: 0.12, leftGrip: 0.3, headX: 0.22, headY: 0.06, headZ: 0.04, spineZ: -0.05 },
)
const catCuddle = arms(
  [1.11, 1.2, -1.1, 1.1, 1.88, -1.95, 0.01, -0.06, 0.15],
  [-0.91, 0.14, -1.22, -0.1, 0.3, -1.17, -0.06, 0.17, -0.62],
  {
    rightGrip: 0.2,
    leftGrip: 0.3,
    headX: 0.16,
    headY: 0,
    headZ: -0.18,
    leftShoulder: 0.08,
    rightShoulder: 0.08,
    spineZ: -0.07,
  },
)
const knitPoint = arms(
  [0.93, 0.62, -0.45, 0.92, 2.22, -1.35, -0.24, -0.5, -0.32],
  [1.03, -0.79, 0.13, -0.52, -1.67, 0.32, -0.25, 0.57, -0.14],
  { rightGrip: 0.8, leftGrip: 0.8, headX: 0.22, headZ: 0.05, chestX: 0.03, spineZ: -0.05 },
)
const knitLoop = arms(
  [0.81, 0.54, -0.43, 0.93, 2.24, -1.33, -0.3, -0.57, -0.27],
  [1.02, -0.82, 0.1, -0.52, -1.64, 0.32, -0.21, 0.57, -0.14],
  { rightGrip: 0.8, leftGrip: 0.8, headX: 0.22, headZ: 0.05, chestX: 0.03, spineZ: -0.05 },
)
const knitShow = arms(
  [0.57, 0.43, -0.29, 0.84, 2.18, -1.31, -0.34, -0.57, 0.01],
  [0.79, -0.58, 0.16, -0.56, -1.65, 0.36, -0.44, 0.57, -0.37],
  { rightGrip: 0.8, leftGrip: 0.8, headX: 0, headZ: -0.13, spineZ: -0.07 },
)

function gulps(pose: ArmPose, progress: number, amount: number): void {
  pose.headX += hop(progress * Math.PI * 22) * 0.03 * during(progress, 0.36, 0.56) * amount
  pose.chestX -= bell((progress - 0.62) / 0.2) * 0.04 * amount
}

/** Knees and breath with every rep. */
function workout(pose: ArmPose, progress: number, amount: number): void {
  for (const rep of [0.27, 0.4, 0.52, 0.66]) kneeBob(pose, bell((progress - rep + 0.07) / 0.14) * 0.8 * amount)
  const effort = during(progress, 0.6, 0.76) * amount
  pose.headZ += Math.sin(progress * Math.PI * 90) * 0.008 * effort
}

/** The rope is overhead at the bottom of every jump: `JUMP` keeps both on one clock. */
function skipping(pose: ArmPose, progress: number, amount: number): void {
  const air = JUMP.height(progress)
  const beat = JUMP.turn(progress)
  pose.rightHandX += Math.cos(beat) * 0.16 * amount
  pose.leftHandX += Math.cos(beat) * 0.16 * amount
  // Knees give on the landing and stretch in the air.
  kneeBob(pose, Math.max(0, 0.5 - air / JUMP.lift) * 1.5 * JUMP.going(progress) * amount)
}

/** Dabs with the wrist, then steps back into her own thoughts about it. */
function dab(pose: ArmPose, progress: number, amount: number): void {
  const work = during(progress, 0.2, 0.62) * amount
  pose.rightHandX += Math.sin(progress * Math.PI * 28) * 0.12 * work
  pose.rightLowerArm += Math.sin(progress * Math.PI * 14) * 0.06 * work
  pose.headZ += Math.sin(progress * Math.PI * 6) * 0.03 * amount
}

function lull(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin(progress * Math.PI * 6) * amount
  pose.spineZ += sway * 0.028
  pose.headZ -= sway * 0.03
  kneeBob(pose, hop(progress * Math.PI * 6) * 0.35 * amount)
}

function rockingChairRhythm(pose: ArmPose, progress: number, amount: number): void {
  const stitch = Math.sin(progress * Math.PI * 30) * during(progress, 0.2, 0.62) * amount
  pose.rightHandZ += stitch * 0.08
  pose.leftHandZ += stitch * 0.05
  pose.headZ += Math.sin(progress * Math.PI * 5) * 0.03 * amount
  kneeBob(pose, bell((progress - 0.66) / 0.12) * 0.7 * amount)
}

export const DAILY_COSY_EMOTES = {
  ...DAILY_SICK_EMOTES,
  'drink-water': {
    seconds: 6.2,
    track: [
      [0.29, waterShow],
      [0.4, waterSip],
      [0.56, waterSip],
      [0.67, waterAah],
    ],
    life: gulps,
  },
  dumbbells: {
    seconds: 7,
    track: [
      [0.24, curlRight],
      [0.31, curlRight],
      [0.42, curlLeft],
      [0.52, curlRight],
      [0.66, curlBoth],
    ],
    life: workout,
  },
  'jump-rope': { seconds: JUMP.seconds, track: [[0, ropeHold]], life: skipping, leap: JUMP.height },
  painting: {
    seconds: 7,
    track: [
      [0.24, paintHigh],
      [0.33, paintLow],
      [0.42, paintHigh],
      [0.51, paintLow],
      [0.58, paintHigh],
      [0.72, paintAdmire],
    ],
    life: dab,
  },
  'pet-cat': {
    seconds: 6.8,
    track: [
      [0.23, catHead],
      [0.32, catBack],
      [0.41, catHead],
      [0.5, catBack],
      [0.58, catHead],
      [0.7, catCuddle],
    ],
    life: lull,
  },
  // Stitch after stitch, and the scarf grows; then she holds it up.
  knitting: {
    seconds: 6.8,
    track: [
      [0.22, knitPoint],
      [0.29, knitLoop],
      [0.36, knitPoint],
      [0.43, knitLoop],
      [0.5, knitPoint],
      [0.57, knitLoop],
      [0.69, knitShow],
    ],
    life: rockingChairRhythm,
  },
} satisfies Record<string, EmoteMove>
