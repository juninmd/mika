/** A day at home: rest, the books, a glass of water and the fridge. Arm angles are solved by IK. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { DAILY_REST_EMOTES } from './emote-daily-rest'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const studyWrite = arms(
  [-0.94, 1.15, 0.88, -1, 0.01, 0.31, 0, 0.54, 0.09],
  [0.23, -0.98, -0.01, 0.32, -0.64, 0.43, -0.11, -0.34, 0.25],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.8,
    leftGrip: 0.1,
    headX: 0.24,
    headY: -0.04,
    headZ: 0.05,
    chestX: 0.08,
    spineZ: -0.05,
  },
)
const studyThink = arms(
  [-0.9, 0.19, 0.17, -1.1, 0, 2.29, 0.05, -0.24, 0],
  [0.23, -0.98, -0.01, 0.32, -0.64, 0.43, -0.11, -0.34, 0.25],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.8,
    leftGrip: 0.1,
    headX: -0.07,
    headY: 0.12,
    headZ: 0.12,
    chestX: 0.03,
    spineZ: -0.06,
  },
)
const studyIdea = arms(
  [-0.97, 0.45, -0.45, -1.1, 0, 1.11, -0.52, -0.53, 0.43],
  [0.23, -0.98, -0.01, 0.32, -0.64, 0.43, -0.11, -0.34, 0.25],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.8,
    leftGrip: 0.1,
    headX: -0.1,
    headZ: -0.1,
    chestX: -0.05,
    spineZ: -0.07,
  },
)
const pourReady = arms(
  [-0.68, -0.41, 0.73, -0.93, 0.99, 1.75, 0, -0.13, -0.05],
  [-0.48, -0.11, -1.03, -0.27, -0.56, -0.69, -0.01, -0.51, 0.05],
  { rightGrip: 0.9, leftGrip: 0.6, headX: 0.16, headZ: -0.04, spineZ: -0.05 },
)
const pourTilt = arms(
  [-1.19, 0.53, 0.66, -1.02, 0.85, 2.06, 0.05, -0.57, -0.37],
  [-0.48, -0.11, -1.03, -0.27, -0.56, -0.69, -0.01, -0.51, 0.05],
  { rightGrip: 0.9, leftGrip: 0.6, headX: 0.2, headZ: 0.05, chestX: 0.03, spineZ: -0.04 },
)
const glassSip = arms(
  [1.03, -0.07, 0.54, 1.1, 2.08, -1.09, -0.41, 0.1, -0.25],
  [-1.1, -0.35, -0.11, -1.1, -0.08, -1.99, 0.32, -0.13, 0.08],
  { rightGrip: 0.3, leftGrip: 0.6, headX: -0.16, chestX: -0.05, spineZ: -0.05 },
)
const glassAah = arms(
  [1.02, -0.05, 0.54, 1.1, 2.02, -1.1, -0.46, 0.09, -0.24],
  [-0.98, 0.15, -0.34, -1.1, -0.45, -1.72, -0.14, 0.38, -0.3],
  { rightGrip: 0.3, leftGrip: 0.6, headX: -0.02, headZ: -0.13, chestX: -0.05, spineZ: -0.08 },
)
const fridgeReach = arms(
  [-0.63, -0.46, 0.27, -0.87, 0.67, 1.61, -0.05, 0.15, 0.93],
  [0.26, 0.26, -0.4, -0.61, -0.48, -1.71, 0.02, -0.55, 0.31],
  { rightGrip: 0.6, leftGrip: 0.3, headX: 0.04, headY: -0.35, spineY: -0.05, spineZ: -0.02 },
)
const fridgePull = arms(
  [-0.78, -0.11, 0.45, -0.64, 0.39, 0.88, 0.05, 0.16, 0.99],
  [0.23, 0.19, -0.34, -0.65, -0.51, -1.77, 0.03, -0.5, 0.35],
  { rightGrip: 0.6, leftGrip: 0.3, headX: 0.02, headY: -0.35, spineY: 0.05, spineZ: -0.07 },
)
const fridgePeek = arms(
  [-0.48, -1.19, 0.78, -0.37, -0.59, 1.81, -0.73, -0.53, 1.01],
  [0.11, -0.97, -0.68, 0.81, -2.6, 0.74, 0.01, -0.4, 0.25],
  { rightGrip: 0.3, leftGrip: 0.6, headX: 0.06, headY: -0.42, headZ: 0.12, spineY: -0.1, spineZ: 0.05 },
)
const fridgeTake = arms(
  [-0.82, -0.66, 0.57, -1.1, 0, 1.77, -0.24, 0.57, -0.07],
  [-0.29, 0.8, -0.96, -0.64, -1.1, -1.45, -0.01, -0.57, -0.01],
  { rightGrip: 0.2, leftGrip: 0.3, headX: 0.02, headY: -0.4, headZ: 0.04, spineY: -0.08, spineZ: 0.05 },
)
const fridgeTreat = arms(
  [-0.73, -0.31, 0.77, -0.72, -0.24, 1.91, -0.38, 0.28, -0.32],
  [-0.73, 0.46, -1.07, -0.56, -2.06, -0.95, 0.15, -0.57, 0.47],
  { rightGrip: 0.15, leftGrip: 0.1, headX: 0.06, headZ: -0.12, chestX: -0.02, spineZ: -0.08 },
)

/** The pencil runs along the lines, stops to think, and goes back faster. */
function studies(pose: ArmPose, progress: number, amount: number): void {
  const writing = Math.max(during(progress, 0.2, 0.48), during(progress, 0.74, 1)) * amount
  pose.rightHandZ += Math.sin(progress * Math.PI * 58) * 0.07 * writing
  pose.rightUpperArmY += Math.sin(progress * Math.PI * 14) * 0.035 * writing
  pose.headY += Math.sin(progress * Math.PI * 14) * 0.03 * writing
  pose.headZ += Math.sin(progress * Math.PI * 9) * 0.03 * during(progress, 0.5, 0.62) * amount
}

function gulpsGlass(pose: ArmPose, progress: number, amount: number): void {
  pose.headX += hop(progress * Math.PI * 24) * 0.03 * during(progress, 0.54, 0.68) * amount
  pose.chestX -= bell((progress - 0.7) / 0.2) * 0.04 * amount
}

/** Leans in to look, shivers at the cold air, and hops with what she found. */
function raidsFridge(pose: ArmPose, progress: number, amount: number): void {
  pose.headY += Math.sin(progress * Math.PI * 16) * 0.05 * during(progress, 0.4, 0.55) * amount
  pose.headX += Math.sin(progress * Math.PI * 11) * 0.05 * during(progress, 0.4, 0.55) * amount
  kneeBob(
    pose,
    (bell((progress - 0.33) / 0.1) * 0.7 + hop(progress * Math.PI * 14) * during(progress, 0.68, 0.9)) * amount,
  )
}

export const DAILY_ROUTINE_EMOTES = {
  ...DAILY_REST_EMOTES,
  'water-glass': {
    seconds: 7,
    track: [
      [0.2, pourReady],
      [0.29, pourTilt],
      [0.41, pourTilt],
      [0.455, pourReady],
      [0.57, glassSip],
      [0.67, glassSip],
      [0.75, glassAah],
    ],
    life: gulpsGlass,
  },
  study: {
    seconds: 8,
    track: [
      [0.3, studyWrite],
      [0.45, studyWrite],
      [0.53, studyThink],
      [0.6, studyThink],
      [0.66, studyIdea],
      [0.71, studyIdea],
      [0.78, studyWrite],
    ],
    life: studies,
  },
  'open-fridge': {
    seconds: 7.6,
    track: [
      [0.2, fridgeReach],
      [0.28, fridgeReach],
      [0.33, fridgePull],
      [0.43, fridgePeek],
      [0.5, fridgePeek],
      [0.61, fridgeTake],
      [0.7, fridgeTreat],
    ],
    life: raidsFridge,
  },
} satisfies Record<string, EmoteMove>
