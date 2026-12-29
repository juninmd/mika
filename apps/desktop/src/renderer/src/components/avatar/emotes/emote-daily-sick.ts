/** The days when the body complains: a sore belly and a cold. Arm angles are solved by IK. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const bellyHold = arms(
  [-0.92, -0.11, 0.69, -0.02, 0.96, 1.57, -0.03, 0.41, 0.47],
  [-0.84, 0.16, -0.84, 0.27, -0.76, -1.12, 0.1, -0.57, -0.65],
  {
    rightGrip: 0.12,
    leftGrip: 0.12,
    headX: 0.12,
    headZ: 0.1,
    chestX: 0.2,
    spineZ: -0.05,
    leftShoulder: 0.07,
    rightShoulder: 0.07,
  },
)
const bellyCramp = arms(
  [-0.91, -0.05, 0.78, -0.01, 0.96, 1.39, 0.04, 0.45, 0.45],
  [-0.83, 0.11, -0.95, 0.25, -0.77, -0.93, 0.12, -0.57, -0.65],
  {
    rightGrip: 0.3,
    leftGrip: 0.3,
    headX: 0.02,
    headZ: -0.1,
    chestX: 0.36,
    spineZ: -0.04,
    leftShoulder: 0.12,
    rightShoulder: 0.12,
  },
)
const bellyRoll = arms(
  [-1.04, -0.21, -0.23, -1.1, 0.03, 2.08, -0.11, -0.15, -0.75],
  [-0.82, 0.08, -0.9, 0.31, -0.71, -1.07, 0.09, -0.55, -0.62],
  { rightGrip: 0.6, leftGrip: 0.12, headX: 0.02, headZ: 0.1, chestX: 0.12, spineZ: -0.05, rightShoulder: 0.06 },
)
const tissueHold = arms(
  [-0.94, -0.08, 0.82, -0.8, 0.18, 1.46, 0.02, 0.13, 0.96],
  [-0.84, 0.54, -0.58, -0.41, 0.7, -1.46, -0.01, 0.14, -0.24],
  { rightGrip: 0.4, leftGrip: 0.12, headX: 0, spineZ: -0.05 },
)
const sneezeAah = arms(
  [-0.96, -0.08, 0.89, -0.83, 0.15, 1.4, -0.01, 0.05, 0.89],
  [-0.84, 0.54, -0.58, -0.41, 0.7, -1.46, -0.01, 0.14, -0.24],
  {
    rightGrip: 0.4,
    leftGrip: 0.12,
    headX: -0.22,
    chestX: -0.13,
    spineZ: -0.05,
    leftShoulder: 0.08,
    rightShoulder: 0.08,
  },
)
const sneezeChoo = arms(
  [-1.11, 0.2, 0.83, -1.1, 0, 2.19, 0.1, 0.02, 0.3],
  [-0.84, 0.54, -0.58, -0.41, 0.7, -1.46, -0.01, 0.14, -0.24],
  { rightGrip: 0.4, leftGrip: 0.12, headX: 0.26, chestX: 0.28, spineZ: -0.05 },
)
const sneezeSniff = arms(
  [-1.08, 0.16, 0.86, -1.1, 0, 2.24, -0.01, -0.08, 0.11],
  [-0.84, 0.54, -0.58, -0.41, 0.7, -1.46, -0.01, 0.14, -0.24],
  { rightGrip: 0.4, leftGrip: 0.12, headX: 0.06, headZ: 0.1, chestX: 0.04, spineZ: -0.05 },
)
/** Doubles over with each cramp, shakes, and shifts from one foot to the other. */
function cramps(pose: ArmPose, progress: number, amount: number): void {
  const pain = (during(progress, 0.24, 0.42) + during(progress, 0.48, 0.62)) * amount
  pose.headZ += Math.sin(progress * Math.PI * 84) * 0.012 * pain
  pose.spineZ += Math.sin(progress * Math.PI * 12) * 0.035 * amount
  pose.headX -= pain * 0.06
  kneeBob(pose, pain * 1.5 + hop(progress * Math.PI * 12) * 0.5 * amount)
}

/** In, in, in… and out all at once. */
function achoo(pose: ArmPose, progress: number, amount: number): void {
  const gasps = bell((progress - 0.2) / 0.08) + bell((progress - 0.28) / 0.08)
  pose.headX -= gasps * 0.05 * amount
  pose.chestX -= gasps * 0.03 * amount
  kneeBob(pose, bell((progress - 0.44) / 0.14) * 1.3 * amount)
  const sniff = bell((progress - 0.66) / 0.05) + bell((progress - 0.73) / 0.05)
  pose.headX -= sniff * 0.05 * amount
}

export const DAILY_SICK_EMOTES = {
  // Two cramps, and the look of someone who has to run with the paper already in her hand.
  'tummy-ache': {
    seconds: 6.8,
    track: [
      [0.22, bellyHold],
      [0.31, bellyCramp],
      [0.39, bellyCramp],
      [0.47, bellyHold],
      [0.55, bellyCramp],
      [0.6, bellyCramp],
      [0.72, bellyRoll],
    ],
    life: cramps,
  },
  sneeze: {
    seconds: 6.2,
    track: [
      [0.2, tissueHold],
      [0.38, sneezeAah],
      [0.44, sneezeAah],
      [0.51, sneezeChoo],
      [0.57, sneezeChoo],
      [0.68, sneezeSniff],
    ],
    life: achoo,
  },
} satisfies Record<string, EmoteMove>
