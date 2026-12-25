/** Party and affection: gifts, toasts and things that float. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const confettiCannonAim = arms(
  [-0.18, 0.26, 1.13, 0.11, 1.49, 0.23, -0.49, 0.16, 0.11],
  [-0.44, -0.1, -1.15, 0.52, -1.71, 0.11, -0.58, 0.24, -0.08],
  { rightGrip: 0.85, leftGrip: 0.85, headX: -0.04, spineZ: -0.05 },
)
const confettiCannonMain = arms(
  [-0.36, 0.38, 1.1, -0.24, 1.51, 0.45, -0.63, -0.06, 0.09],
  [-0.79, -0.04, -1.18, 0.59, -1.57, 0.1, -0.75, 0.41, -0.07],
  { rightGrip: 0.85, leftGrip: 0.85, chestX: -0.07, headX: -0.12, spineZ: -0.05 },
)

const blowKissKiss = arms(
  [-0.48, 0.48, 1.12, 0.46, 2.36, -0.48, -0.9, 0.06, 0.39],
  [-0.25, -0.01, -1.05, 0.34, -1.79, -0.2, -0.68, 0.06, -0.64],
  { rightGrip: 0.1, leftGrip: 0.25, headX: 0.05, headZ: -0.08, spineZ: -0.08 },
)
const blowKissMain = arms(
  [-0.6, 0.73, 1.07, 1.17, 2.73, -1.71, -0.9, 0.19, -0.58],
  [-0.25, -0.02, -1.04, 0.34, -1.79, -0.2, -0.71, 0.06, -0.65],
  { rightGrip: 0, leftGrip: 0.25, headZ: -0.14, headX: -0.03, chestX: 0.04, spineY: 0.1, spineZ: -0.08 },
)

const soapBubblesMain = arms(
  [-0.4, 0.5, 0.73, 0.4, 2.11, -0.52, -0.9, -0.56, -0.02],
  [-0.17, -0.24, -1.13, 0.09, -1.61, -0.16, -0.5, 0.08, -0.15],
  { rightGrip: 0.85, leftGrip: 0.7, headX: 0.02, headZ: -0.06, spineZ: -0.07 },
)

const sparklerMain = arms(
  [-0.68, 0.29, 0.66, 0.16, 1.53, -0.39, -0.91, -0.57, 0.18],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.95, leftGrip: 0.35, headZ: -0.1, spineZ: -0.07 },
)

const openGiftHold = arms(
  [-0.47, -0.38, 1.06, -0.49, 0.09, 1.5, -0.31, 0.23, 0.09],
  [-0.46, 0.36, -1.06, -0.5, -0.08, -1.5, -0.3, -0.23, -0.09],
  { rightGrip: 0.05, leftGrip: 0.05, headX: 0.12, spineZ: -0.05 },
)
const openGiftMain = arms(
  [-1.31, 0.19, 0.55, -0.91, 0.86, 1.41, 0.42, 0.27, 0.55],
  [-0.49, 0.3, -1.08, -0.46, 0.03, -1.49, -0.37, -0.24, -0.14],
  { rightGrip: 0.45, leftGrip: 0.05, headX: -0.02, chestX: -0.05, spineZ: -0.06 },
)

const balloonsHold = arms(
  [-0.3, 0.37, 0.89, -0.03, 1.91, -0.26, -0.73, -0.55, 0.09],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.95, leftGrip: 0.35, headX: -0.06, headZ: -0.06, spineZ: -0.07 },
)
const balloonsMain = arms(
  [-0.91, 0.63, 0.36, 0.01, 1.25, -0.24, 0.07, -0.14, -0.45],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { rightGrip: 0, leftGrip: 0.35, headX: -0.2, headZ: -0.04, spineZ: -0.07 },
)

const toastMain = arms(
  [-1.38, -0.05, 1.23, 0.06, 0.98, 0.45, -0.47, -0.54, 0.07],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.8, leftGrip: 0.35, headZ: -0.08, chestX: 0.03, spineY: 0.08, spineZ: -0.07 },
)
const toastSip = arms(
  [-0.79, 0.12, 0.89, 0.76, 2.23, -0.31, -0.91, -0.56, 0.12],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { rightGrip: 0.8, leftGrip: 0.35, headX: -0.1, spineZ: -0.07 },
)

const offerRoseSmell = arms(
  [-0.36, 0.1, 1.09, 0.35, 2.12, -0.03, -0.65, -0.48, 0.14],
  [-0.22, 0.03, -1.04, 0.34, -1.68, -0.33, -0.56, -0.04, -0.54],
  { rightGrip: 0.9, leftGrip: 0.25, headX: 0.14, headZ: -0.05, spineZ: -0.07 },
)
const offerRoseMain = arms(
  [-0.86, 0.34, 1.29, 0.14, 1.11, 0.03, -0.59, -0.24, 0.05],
  [-0.22, 0.02, -1.02, 0.34, -1.69, -0.33, -0.6, -0.05, -0.54],
  { rightGrip: 0.9, leftGrip: 0.25, headZ: -0.13, headX: 0, chestX: 0.05, spineY: 0.1, spineZ: -0.08 },
)

function cheerBob(pose: ArmPose, progress: number, amount: number): void {
  kneeBob(pose, hop((progress - 0.44) * Math.PI * 8) * amount * swell(progress, 0.44))
}

/** Three breaths: chest falls and the head dips toward the wand on each one. */
function breathOut(pose: ArmPose, progress: number, amount: number): void {
  const breath = hop(progress * Math.PI * 4) * amount
  pose.chestX += breath * 0.04
  pose.headX += breath * 0.03
}

function drawLight(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 10
  const reach = amount * swell(progress, 0.2)
  pose.rightLowerArmY += Math.sin(turn) * 0.26 * reach
  pose.rightLowerArm += Math.cos(turn) * 0.26 * reach
  pose.spineZ += Math.sin(turn) * 0.03 * reach
}

function bobString(pose: ArmPose, progress: number, amount: number): void {
  pose.rightLowerArm -= hop(progress * Math.PI * 5) * amount * 0.07
}

const CLINK: Keyframes = [
  [0.3, 0],
  [0.37, 1],
  [0.46, 0],
]

function clink(pose: ArmPose, progress: number): void {
  const push = sampleKeys(CLINK, progress)
  pose.rightUpperArmX -= push * 0.1
  pose.spineY += push * 0.05
}

export const PARTY_EMOTES = {
  // Holds the tube with both hands; the shot kicks her arms up.
  'confetti-cannon': {
    seconds: 4,
    track: [
      [0.34, confettiCannonAim],
      [0.44, confettiCannonMain],
    ],
    life: cheerBob,
  },
  // Fingertips to the lips, then the kiss is sent off the open palm.
  'blow-kiss': {
    seconds: 4,
    track: [
      [0.4, blowKissKiss],
      [0.54, blowKissMain],
    ],
  },
  // Wand at her lips, bottle in the other hand; every breath sends a string of bubbles.
  'soap-bubbles': { seconds: 6, track: [[0, soapBubblesMain]], life: breathOut },
  // Draws slow loops of light in the air.
  sparkler: { seconds: 5.6, track: [[0, sparklerMain]], life: drawLight },
  // Holds the box out and lifts the lid: light pours out.
  'open-gift': {
    seconds: 5,
    track: [
      [0.4, openGiftHold],
      [0.52, openGiftMain],
    ],
  },
  // Holds a bunch of balloons and lets them go.
  balloons: {
    seconds: 5.6,
    track: [
      [0.5, balloonsHold],
      [0.62, balloonsMain],
    ],
    life: bobString,
  },
  // Raises the glass to the viewer, clinks, drinks.
  toast: {
    seconds: 4.8,
    track: [
      [0.42, toastMain],
      [0.58, toastSip],
    ],
    life: clink,
  },
  // Smells the rose, then holds it out.
  'offer-rose': {
    seconds: 4.6,
    track: [
      [0.4, offerRoseSmell],
      [0.54, offerRoseMain],
    ],
  },
} satisfies Record<string, EmoteMove>
