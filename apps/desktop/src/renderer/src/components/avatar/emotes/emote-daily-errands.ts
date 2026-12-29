/** The delivery, the shops, a selfie and a call. Arm angles are solved by IK. */
import { SELFIES } from '../props/models-daily-phone'
import type { ArmPose } from '../vrm-body-rig'
import { bell, easePose, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const orderTap = arms(
  [-1.05, 0.09, 0.99, 0.02, 1, 0.78, 0.01, 0.57, 0.53],
  [-0.87, 0.25, -0.76, -0.77, -0.85, -1.67, -0.03, -0.04, -0.32],
  { rightGrip: 0.45, leftGrip: 0.55, headX: 0.22, headY: 0.08, headZ: -0.04, chestX: 0.03, spineZ: -0.05 },
)
const orderHear = arms(
  [-1.02, 0.03, 0.58, -0.5, 2.5, -0.09, -0.1, 0.23, 0.22],
  [-0.7, 0.26, -0.67, -0.69, -0.75, -1.43, -0.04, -0.04, -0.5],
  { rightGrip: 0.15, leftGrip: 0.55, headX: -0.04, headY: -0.12, headZ: 0.14, spineZ: -0.04 },
)
const orderGrab = arms(
  [-0.6, -0.43, 0.82, -0.61, 0.79, 1.47, 0.01, 0.13, -0.2],
  [-0.58, 0.34, -0.8, -0.56, -0.61, -1.36, 0.04, -0.21, 0.12],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.1, headZ: -0.06, spineZ: -0.05 },
)
const orderSmell = arms(
  [-0.64, -0.58, 0.7, -0.76, 0.69, 1.92, 0.07, 0.1, -0.31],
  [-0.59, 0.5, -0.7, -0.72, -0.58, -1.79, 0.07, -0.18, 0.23],
  {
    rightGrip: 0.2,
    leftGrip: 0.2,
    headX: 0.2,
    headZ: 0.08,
    chestX: 0.05,
    leftShoulder: 0.06,
    rightShoulder: 0.06,
    spineZ: -0.05,
  },
)
const bagsLow = arms(
  [-0.98, -0.36, 0.06, 0.18, 0.28, 1.48, -0.01, -0.57, -0.12],
  [0.56, -0.66, 0.21, -0.7, 0.51, -1.16, -0.07, -0.07, -0.18],
  { rightGrip: 0.95, leftGrip: 0.95, headZ: -0.05, spineZ: -0.05 },
)
const bagsHigh = arms(
  [-0.87, 0.42, -0.79, -0.12, 0.17, 1.71, -0.05, -0.57, -0.08],
  [0.6, -0.24, 1.15, -0.45, 0.61, -1.37, -0.05, -0.03, -0.21],
  { rightGrip: 0.95, leftGrip: 0.95, headX: -0.06, headZ: 0.08, chestX: -0.05, spineZ: -0.04 },
)
const bagsWide = arms(
  [-1.01, -0.07, -0.38, 0.06, 0.31, 1.54, 0.01, -0.57, 0.02],
  [0.56, -0.4, 0.55, -0.55, 0.54, -1.13, -0.04, -0.08, -0.29],
  { rightGrip: 0.95, leftGrip: 0.95, headZ: 0.03, spineZ: -0.05 },
)
const selfiePeace = arms(
  [0.08, 0.65, -0.75, -1.1, 0.04, 0.04, -0.75, -0.42, 1],
  [0.42, -1.06, -0.3, 0.16, -0.31, 2.3, -0.12, 0.16, 0.1],
  { rightGrip: 0.5, leftGrip: 1, leftPeace: 1, headX: -0.03, headY: -0.12, headZ: 0.1, spineZ: -0.02 },
)
const selfieCheek = arms(
  [0.08, 0.65, -0.75, -1.1, 0.04, 0.04, -0.75, -0.42, 1],
  [-0.48, -0.69, -0.86, -0.09, -2.59, 0.32, -0.2, -0.57, 0.2],
  { rightGrip: 0.5, leftGrip: 0.25, headX: -0.02, headY: -0.14, headZ: -0.12, spineZ: -0.05 },
)
const selfieUp = arms(
  [0.08, 0.65, -0.75, -1.1, 0.04, 0.04, -0.75, -0.42, 1],
  [-0.1, -0.56, 0.15, -0.31, -0.55, 1.38, -0.3, 0.07, -0.13],
  { rightGrip: 0.5, leftGrip: 0.02, headX: -0.06, headY: -0.12, headZ: 0.06, chestX: -0.04, spineZ: -0.02 },
)
const callListen = arms(
  [1.05, -0.12, 0.5, 0.53, -2.52, -0.19, 0.61, -0.58, 0.07],
  [-0.52, -0.37, -0.97, -0.42, -0.38, -1.14, -0.01, -0.38, -0.71],
  { rightGrip: 0.55, leftGrip: 0.3, headZ: 0.12, headX: 0.03, spineZ: -0.05 },
)
const callTalk = arms(
  [1.05, -0.12, 0.5, 0.53, -2.52, -0.19, 0.61, -0.58, 0.07],
  [-0.62, 0.32, -0.61, -0.99, 0.11, -1.59, -0.34, -0.38, 0.1],
  { rightGrip: 0.55, leftGrip: 0.05, headZ: 0.09, headY: 0.08, spineZ: -0.07 },
)
const callLaugh = arms(
  [1.05, -0.12, 0.5, 0.53, -2.52, -0.19, 0.61, -0.58, 0.07],
  [-0.91, 0.04, -0.91, -0.92, -0.16, -1.82, -0.04, -0.29, -0.55],
  { rightGrip: 0.55, leftGrip: 0.2, headX: -0.08, headZ: 0.17, chestX: -0.05, spineZ: -0.03 },
)

/** Taps the order in, then cannot keep still with the bag in her arms. */
function hungry(pose: ArmPose, progress: number, amount: number): void {
  const tap = during(progress, 0.2, 0.38) * amount
  pose.rightHandX += hop(progress * Math.PI * 34) * 0.22 * tap
  const joy = during(progress, 0.6, 0.86) * amount
  pose.spineZ += Math.sin(progress * Math.PI * 14) * 0.03 * joy
  pose.headX += bell((progress - 0.68) / 0.12) * 0.06 * amount
  kneeBob(pose, hop(progress * Math.PI * 14) * 0.8 * joy + bell((progress - 0.36) / 0.1) * amount)
}
const doorbellHop = (progress: number): number => bell((progress - 0.42) / 0.07) * 0.05

function shopWalk(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 9
  pose.spineZ += Math.sin(beat) * 0.03 * amount
  pose.headZ -= Math.sin(beat) * 0.04 * amount
  kneeBob(pose, hop(beat) * 0.6 * amount)
}

/** A tiny give at every shot. */
function strikePose(pose: ArmPose, progress: number, amount: number): void {
  for (const shot of SELFIES) kneeBob(pose, bell((progress - shot + 0.05) / 0.1) * 0.7 * amount)
  pose.headZ += Math.sin(progress * Math.PI * 5) * 0.015 * amount
}

/** Nods along, talks with the free hand, laughs with the shoulders. */
function chat(pose: ArmPose, progress: number, amount: number): void {
  pose.headX += hop(progress * Math.PI * 16) * 0.05 * during(progress, 0.2, 0.42) * amount
  const talk = during(progress, 0.4, 0.62) * amount
  pose.leftHandX += Math.sin(progress * Math.PI * 22) * 0.16 * talk
  pose.leftLowerArm += Math.sin(progress * Math.PI * 22 - 0.6) * 0.09 * talk
  const giggle = Math.sin(progress * Math.PI * 38) * during(progress, 0.62, 0.86) * amount
  pose.leftShoulder += giggle * 0.03
  pose.rightShoulder += giggle * 0.03
  pose.chestX += giggle * 0.02
  pose.headX += giggle * 0.025
}

const twirl = (progress: number) => ({
  x: 0,
  z: 0,
  turn: 0,
  spin: Math.PI * 2 * easePose((progress - 0.36) / 0.36),
})

export const DAILY_ERRAND_EMOTES = {
  // Taps the order, hears the bell, and has the bag in her arms.
  'order-delivery': {
    seconds: 6.8,
    track: [
      [0.22, orderTap],
      [0.36, orderTap],
      [0.45, orderHear],
      [0.49, orderHear],
      [0.6, orderGrab],
      [0.7, orderSmell],
    ],
    life: hungry,
    leap: doorbellHop,
  },
  // Lifts the haul, spins with the bags flying out, and lifts it again.
  'shopping-bags': {
    seconds: 6.8,
    track: [
      [0.26, bagsLow],
      [0.36, bagsHigh],
      [0.44, bagsWide],
      [0.6, bagsWide],
      [0.72, bagsHigh],
    ],
    life: shopWalk,
    walk: twirl,
  },
  selfie: {
    seconds: 6.6,
    track: [
      [0.24, selfiePeace],
      [0.36, selfiePeace],
      [0.45, selfieCheek],
      [0.56, selfieCheek],
      [0.66, selfieUp],
    ],
    life: strikePose,
  },
  'phone-call': {
    seconds: 6.6,
    track: [
      [0.25, callListen],
      [0.4, callListen],
      [0.47, callTalk],
      [0.58, callTalk],
      [0.68, callLaugh],
    ],
    life: chat,
  },
} satisfies Record<string, EmoteMove>
