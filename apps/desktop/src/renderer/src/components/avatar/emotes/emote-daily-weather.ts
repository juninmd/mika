/** What the weather does to her: cold, heat, a gale and the first snow. Arm angles are solved by IK. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const coldHug = arms(
  [-0.94, -0.07, 1.42, -0.54, 0.7, 1.93, 0.09, 0, 0.12],
  [-0.84, -0.27, -1.5, -0.51, -0.85, -1.49, 0.03, -0.27, -0.27],
  {
    rightGrip: 0.2,
    leftGrip: 0.2,
    headX: 0.14,
    headZ: 0.05,
    chestX: 0.13,
    spineZ: -0.05,
    leftShoulder: 0.13,
    rightShoulder: 0.13,
  },
)
const coldRub = arms(
  [-0.85, 0.02, 1.37, -0.37, 0.82, 1.71, 0.09, 0.19, 0.17],
  [-1, -0.14, -1.5, -0.61, -0.74, -1.74, 0, -0.13, -0.17],
  {
    rightGrip: 0.2,
    leftGrip: 0.2,
    headX: 0.14,
    headZ: -0.03,
    chestX: 0.13,
    spineZ: -0.05,
    leftShoulder: 0.13,
    rightShoulder: 0.13,
  },
)
const coldBlow = arms(
  [-0.42, 0.11, 1.14, 1.1, 2.46, -0.61, 0.08, 0.45, -0.26],
  [-0.16, -0.61, -1.11, 0.5, -2.4, 0.58, -0.01, -0.5, 0.25],
  { rightGrip: 0.35, leftGrip: 0.35, headX: 0.12, chestX: 0.1, spineZ: -0.05, leftShoulder: 0.12, rightShoulder: 0.12 },
)
const hotFan = arms(
  [-1.07, 0.03, 0.47, -1.1, 0, 1.63, -0.34, 0.57, 0.62],
  [-0.71, 0.49, -0.05, 0.31, -0.59, -1.74, -0.03, -0.53, 0.37],
  { rightGrip: 0.03, leftGrip: 0.3, headX: -0.08, headZ: 0.1, chestX: 0.02, spineZ: -0.06 },
)
const hotWipe = arms(
  [-0.34, -0.41, 0.71, -0.13, 0.43, 0.95, 0.05, -0.04, -0.1],
  [0.2, -0.31, 0.47, 0.5, -0.58, 2.17, -0.05, -0.36, 0.22],
  { rightGrip: 0.15, leftGrip: 0.25, headX: 0.08, headZ: -0.1, chestX: 0.08, spineZ: -0.07 },
)
const hotBliss = arms(
  [0.07, 0.14, 1.23, 1.04, 1.22, -1.82, -0.08, 0.16, -0.93],
  [-0.23, 0.91, -1.17, -0.19, -1.53, -0.34, -0.1, -0.37, 0.5],
  { rightGrip: 0.05, leftGrip: 0.05, headX: -0.14, headY: -0.3, headZ: 0.05, chestX: -0.07, spineZ: -0.01 },
)
const galeHold = arms(
  [-0.38, 0.13, 1.13, -0.42, 1.82, 0.81, 0.12, -0.57, -0.13],
  [-0.84, 0.14, -0.9, -0.61, -0.17, -1.63, -0.03, -0.25, -0.1],
  { rightGrip: 0.95, leftGrip: 0.95, headX: 0.1, headY: 0.1, chestX: 0.1, spineZ: -0.2 },
)
const galePull = arms(
  [-0.94, -0.08, 0.64, -0.97, 0.28, 1.9, -0.08, -0.32, -0.38],
  [-0.78, -0.26, -1.34, -0.66, -0.9, -1.35, 0.05, 0.45, 0.5],
  { rightGrip: 0.95, leftGrip: 0.95, headX: -0.08, headY: -0.12, chestX: -0.05, spineZ: 0.09 },
)
const galeHair = arms(
  [-0.72, -0.66, 0.32, -0.83, 0.39, 1.61, 0, -0.04, 0.37],
  [-1.1, -0.42, -0.37, 0.25, -2.34, 0.65, -0.45, 0.18, 0.38],
  { rightGrip: 0.95, leftGrip: 0.2, headX: 0.06, headZ: 0.1, chestX: 0.05, spineZ: -0.13 },
)
const snowCatch = arms(
  [-0.89, -0.31, 0.73, -0.93, -0.15, 1.75, -0.26, 0.34, -0.56],
  [-0.84, 0.37, -0.83, -0.96, 0.13, -1.69, -0.28, -0.27, 0.51],
  { rightGrip: 0.1, leftGrip: 0.1, headX: -0.2, headY: 0.08, chestX: -0.05, spineZ: -0.05 },
)
const snowPat = arms(
  [-0.3, -0.66, 0.66, -0.55, 0.89, 1.3, -0.02, 0.17, 0.16],
  [0.81, -0.74, -0.49, 0.12, -0.55, 1.41, -0.01, 0.2, -0.09],
  { rightGrip: 0.2, leftGrip: 0.1, headX: 0.1, headY: 0.32, headZ: -0.08, spineY: 0.06, spineZ: -0.12 },
)
const snowCheer = arms(
  [-0.98, 0.22, -0.21, -1.01, 1.27, 0.6, 0.14, -0.2, -0.19],
  [0.8, -0.7, -0.55, 0.12, -0.56, 1.4, -0.01, 0.2, -0.09],
  { rightGrip: 0.03, leftGrip: 0.1, headX: -0.06, headY: 0.05, headZ: -0.12, chestX: -0.04, spineZ: -0.11 },
)

/** Teeth and knees: two close frequencies beat against each other, as a real shiver does. */
function shiver(pose: ArmPose, progress: number, amount: number): void {
  const phase = progress * Math.PI * 2
  const shake = (Math.sin(phase * 62) + Math.sin(phase * 53)) * 0.5 * during(progress, 0.16, 0.92) * amount
  pose.headZ += shake * 0.016
  pose.spineZ += shake * 0.009
  pose.leftShoulder += shake * 0.012
  pose.rightShoulder -= shake * 0.012
  kneeBob(pose, (0.6 + hop(phase * 5) * 0.4) * amount)
}

/** Fans herself with the hand, wipes her brow, and melts in front of the fan. */
function swelter(pose: ArmPose, progress: number, amount: number): void {
  const flap = Math.sin(progress * Math.PI * 36) * during(progress, 0.2, 0.38) * amount
  pose.rightHandY += flap * 0.3
  pose.rightLowerArm += flap * 0.05
  const wipe = Math.sin(((progress - 0.45) / 0.1) * Math.PI) * during(progress, 0.42, 0.58) * amount
  pose.headY += wipe * 0.08
  pose.spineZ += Math.sin(progress * Math.PI * 5) * 0.025 * amount
  pose.chestX += hop(progress * Math.PI * 12) * 0.02 * amount
}

/** Every gust pushes her; the one at 0.48 takes the umbrella inside out. */
function struggle(pose: ArmPose, progress: number, amount: number): void {
  const gusts = Math.sin(progress * Math.PI * 10) * 0.5 + Math.sin(progress * Math.PI * 23) * 0.3
  pose.spineZ += gusts * 0.035 * amount
  pose.headZ += gusts * 0.03 * amount
  pose.rightHandZ += gusts * 0.05 * amount
  kneeBob(pose, (0.8 + bell((progress - 0.44) / 0.14) * 0.8) * amount)
}

/** Bounces on her toes while it falls, and pats the snowman's hat. */
function snowJoy(pose: ArmPose, progress: number, amount: number): void {
  kneeBob(pose, hop(progress * Math.PI * 9) * 0.6 * amount)
  pose.headZ += Math.sin(progress * Math.PI * 7) * 0.03 * amount
  const pats = hop(progress * Math.PI * 20) * during(progress, 0.5, 0.68) * amount
  pose.leftHandZ += pats * 0.16
  pose.rightHandZ += Math.sin(progress * Math.PI * 24) * 0.2 * during(progress, 0.7, 0.9) * amount
}

export const DAILY_WEATHER_EMOTES = {
  'feel-cold': {
    seconds: 6.8,
    track: [
      [0.23, coldHug],
      [0.3, coldRub],
      [0.37, coldHug],
      [0.44, coldRub],
      [0.55, coldBlow],
      [0.66, coldBlow],
      [0.76, coldHug],
    ],
    life: shiver,
  },
  'feel-hot': {
    seconds: 7,
    track: [
      [0.22, hotFan],
      [0.32, hotFan],
      [0.47, hotWipe],
      [0.55, hotWipe],
      [0.67, hotBliss],
    ],
    life: swelter,
  },
  gale: {
    seconds: 7,
    track: [
      [0.22, galeHold],
      [0.44, galeHold],
      [0.51, galePull],
      [0.6, galePull],
      [0.71, galeHair],
    ],
    life: struggle,
  },
  'snow-day': {
    seconds: 7.4,
    track: [
      [0.22, snowCatch],
      [0.38, snowCatch],
      [0.5, snowPat],
      [0.63, snowPat],
      [0.73, snowCheer],
    ],
    life: snowJoy,
  },
} satisfies Record<string, EmoteMove>
