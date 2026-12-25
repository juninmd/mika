/** Magic and showtime: tricks, weather and power-ups. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'
import { juggleTurns } from './juggle-clock'

const magicWandRaise = arms(
  [-1.69, 0.17, 0.36, -0.62, 0.2, 1.42, -0.33, -0.56, -0.02],
  [0.2, -0.05, -0.95, -0.03, -1.75, 0.07, 0.9, 0.56, 0.14],
  { rightGrip: 0.9, leftGrip: 0.15, headX: -0.08, headZ: -0.06, spineZ: -0.08 },
)
const magicWandMain = arms(
  [-1.45, 0.36, 0.94, -0.25, -0.1, 1.04, -0.29, -0.57, -0.02],
  [0.21, 0.1, -0.89, 0.03, -1.85, 0.09, 0.9, 0.55, 0.07],
  { rightGrip: 0.9, leftGrip: 0.15, chestX: 0.05, spineY: 0.15, spineZ: -0.06, headZ: -0.08 },
)

const lightningCallRaise = arms(
  [-1.65, 1.1, 0.21, -0.28, 0.65, 0.05, 0.05, -0.16, -0.02],
  [0.19, 0.26, -0.68, 0.19, -1.67, -0.41, 0.49, 0.42, -0.03],
  { rightGrip: 0.95, rightPeace: 0, leftGrip: 0.2, chestX: -0.06, headX: -0.06, spineZ: -0.06 },
)
const lightningCallMain = arms(
  [-0.89, 1.17, 0.8, 0, 0.56, 0.03, 0.07, -0.3, 0.11],
  [0.33, 0.28, -0.67, 0.13, -1.74, -0.44, 0.47, 0.42, 0.04],
  { rightGrip: 0.3, leftGrip: 0.2, chestX: 0.07, spineY: 0.22, spineZ: -0.04, headX: 0.05 },
)

const crystalBallMain = arms(
  [-0.24, 0.15, 1.01, 0.11, 1.59, 0, -0.57, 0.27, 0.21],
  [-0.42, 0.14, -1.02, 0.17, -1.6, -0.28, -0.58, -0.27, -0.22],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.12, chestX: 0.04, spineZ: -0.05 },
)

const juggleMain = arms(
  [-0.57, -0.47, 0.93, -0.69, -0.08, 1.47, -0.5, 0.06, 0.11],
  [-0.58, 0.49, -0.93, -0.67, 0.09, -1.47, -0.49, -0.06, -0.11],
  { rightGrip: 0.12, leftGrip: 0.12, headX: -0.07, spineZ: -0.03 },
)

const coinFlipFlick = arms(
  [-0.52, 0.03, 1.1, 0.02, 1.52, 0.33, -0.58, -0.29, 0.2],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.9, rightThumb: 0, leftGrip: 0.35, headX: 0.04, spineZ: -0.07 },
)
const coinFlipMain = arms(
  [-0.88, -0.48, 1.14, -0.65, 0.41, 1.44, -0.9, 0.05, -0.31],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { rightGrip: 0.1, leftGrip: 0.35, headX: 0.05, headZ: -0.1, spineZ: -0.07 },
)

const levelUpGather = arms(
  [0.05, 0.34, 1.05, 0.21, 1.71, -0.23, -0.84, 0.54, 0.58],
  [-0.03, -0.21, -1.05, 0.36, -1.71, 0.21, -0.85, -0.55, -0.57],
  {
    rightGrip: 0.9,
    leftGrip: 0.9,
    chestX: 0.1,
    headX: 0.14,
    spineZ: -0.03,
    leftUpperLegX: -0.12,
    rightUpperLegX: -0.12,
    leftLowerLegX: 0.2,
    rightLowerLegX: 0.24,
    hipsY: -0.035,
  },
)
const levelUpMain = arms(
  [-0.9, 1.03, -0.35, -0.11, 0.7, -0.3, -0.68, -0.16, -0.09],
  [0.11, -0.03, -1.06, 0.3, -2, 0.07, -0.9, -0.56, -0.52],
  { rightGrip: 1, leftGrip: 0.95, chestX: -0.08, headX: -0.1, spineZ: -0.05 },
)

const singMain = arms(
  [-0.53, 0.21, 0.89, 0.28, 2.16, -0.15, -0.9, -0.55, 0.26],
  [-0.17, -0.5, -1.16, 0.4, -2.29, 1.48, -0.9, 0.04, 0.41],
  { rightGrip: 0.9, leftGrip: 0.1, headX: -0.03, headZ: -0.07, spineZ: -0.06 },
)
const singReach = arms(
  [-0.51, 0.24, 0.86, 0.31, 2.17, -0.2, -0.9, -0.55, 0.25],
  [-0.65, -0.46, -0.23, 0.56, -1.23, 1.04, -0.5, 0.48, 0.32],
  { rightGrip: 0.9, leftGrip: 0.1, headX: -0.12, headZ: -0.03, chestX: -0.06, spineZ: -0.09 },
)

const umbrellaMain = arms(
  [-0.13, 0.25, 1.01, 0.03, 1.84, 0.03, -0.61, -0.26, 0.18],
  [-0.81, 0.47, -0.78, -1.01, 0.1, -1.47, -0.45, -0.21, 0.31],
  { rightGrip: 0.9, leftGrip: 0.05, headX: -0.05, headZ: -0.08, spineZ: -0.07 },
)

function swirl(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 12
  const reach = amount * bell((progress - 0.14) / 0.32)
  pose.rightLowerArmY += Math.sin(turn) * 0.24 * reach
  pose.rightLowerArm += Math.cos(turn) * 0.2 * reach
}

function scry(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 6
  pose.rightUpperArmX += Math.sin(turn) * 0.09 * amount
  pose.leftUpperArmX -= Math.sin(turn) * 0.09 * amount
  pose.rightHandZ += Math.cos(turn) * 0.16 * amount
  pose.leftHandZ += Math.cos(turn) * 0.16 * amount
  pose.headY += Math.sin(turn * 0.5) * 0.05 * amount
}

/** Each hand dips to catch and lifts to throw, half a beat apart: the balls follow the same clock. */
function juggle(pose: ArmPose, progress: number, amount: number): void {
  const turn = juggleTurns(progress) * Math.PI * 2
  pose.rightLowerArm += Math.cos(turn) * 0.13 * amount
  pose.leftLowerArm += Math.cos(turn) * 0.13 * amount
  pose.headY += Math.sin(turn) * 0.05 * amount
  kneeBob(pose, hop(turn) * amount * 0.35)
}

const FLICK: Keyframes = [
  [0.26, 0],
  [0.33, 1],
  [0.42, 0],
]
/** The palm gives a little as the coin lands on it. */
const CATCH: Keyframes = [
  [0.57, 0],
  [0.62, 1],
  [0.7, 0],
]

function flick(pose: ArmPose, progress: number): void {
  const up = sampleKeys(FLICK, progress)
  const down = sampleKeys(CATCH, progress)
  pose.rightLowerArm += (up - down) * 0.12
  pose.headX -= up * 0.1
}

function powerBob(pose: ArmPose, progress: number, amount: number): void {
  kneeBob(pose, hop((progress - 0.46) * Math.PI * 7) * amount * swell(progress, 0.46) * 0.8)
}

function singSway(pose: ArmPose, progress: number, amount: number): void {
  const beat = Math.sin(progress * Math.PI * 7) * amount
  pose.spineZ += beat * 0.06
  pose.headZ -= beat * 0.05
  pose.leftLowerArm += beat * 0.1
  kneeBob(pose, hop(progress * Math.PI * 7) * amount * 0.6)
}

function rainSway(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 4
  pose.spineZ += Math.sin(turn) * 0.035 * amount
  pose.leftLowerArm += Math.sin(turn * 1.5) * 0.06 * amount
  pose.headY += Math.sin(turn * 0.5) * 0.12 * amount
}

export const MAGIC_EMOTES = {
  // Swirls the wand over her head and casts at the viewer.
  'magic-wand': {
    seconds: 4.6,
    track: [
      [0.42, magicWandRaise],
      [0.54, magicWandMain],
    ],
    life: swirl,
  },
  // Calls the storm down on her raised hand, then points it at the viewer.
  'lightning-call': {
    seconds: 4.4,
    track: [
      [0.44, lightningCallRaise],
      [0.56, lightningCallMain],
    ],
  },
  // Hands circle the glowing ball without touching it.
  'crystal-ball': { seconds: 5.6, track: [[0, crystalBallMain]], life: scry },
  // Three balls in a cascade.
  juggle: { seconds: 6, track: [[0, juggleMain]], life: juggle },
  // Flicks the coin up, catches it on the open palm and shows it.
  'coin-flip': {
    seconds: 4.4,
    track: [
      [0.34, coinFlipFlick],
      [0.5, coinFlipMain],
    ],
    life: flick,
  },
  // Gathers strength and punches the sky as the light column rises.
  'level-up': {
    seconds: 4.6,
    track: [
      [0.34, levelUpGather],
      [0.46, levelUpMain],
    ],
    life: powerBob,
  },
  // Microphone at her lips, the free hand carries the high note.
  sing: {
    seconds: 6,
    track: [
      [0.46, singMain],
      [0.6, singReach],
    ],
    life: singSway,
  },
  // Under the umbrella, a palm out to feel the rain.
  umbrella: { seconds: 6, track: [[0, umbrellaMain]], life: rainSway },
} satisfies Record<string, EmoteMove>
