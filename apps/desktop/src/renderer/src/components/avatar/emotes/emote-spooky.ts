/** Halloween and the geek’s day. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const pumpkinHold = arms(
  [-0.12, -0.13, 1.28, 0.23, 1.63, 0.17, -0.91, -0.06, 0.2],
  [-0.5, 0.4, -0.95, -0.5, -0.28, -1.63, 0.03, -0.21, -0.07],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.08, spineZ: -0.05 },
)
const pumpkinScare = arms(
  [-0.92, -0.2, 1.31, -0.05, 1.12, 0.57, -0.9, -0.28, 0.05],
  [-1.04, 0.2, -1.16, -0.63, -0.19, -1.19, -0.09, 0.1, 0.01],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.04, chestX: 0.08, spineZ: -0.04 },
)
const ghostIdle = arms(
  [0.29, -0.24, 0.97, 0.45, 1.76, -0.18, -0.56, -0.41, -0.09],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.35, leftGrip: 0.35, spineZ: -0.05 },
)
const ghostStartle = arms(
  [-0.53, 0.1, 0.94, 0.15, 2.45, -0.03, -0.4, 0.21, -0.41],
  [-0.59, -0.02, -0.94, 0.11, -2.45, -0.06, -0.52, -0.22, 0.42],
  {
    rightGrip: 0.1,
    leftGrip: 0.1,
    headX: -0.06,
    headY: -0.12,
    leftShoulder: 0.08,
    rightShoulder: 0.08,
    spineZ: 0.03,
    chestX: -0.05,
  },
)
const ghostLaugh = arms(
  [-0.4, 0.55, 0.93, 0.44, 2.34, -0.4, -0.9, 0.23, 0.06],
  [-0.02, -0.1, -0.85, 0.49, -1.81, -0.06, -0.67, -0.17, -0.63],
  { rightGrip: 0.4, leftGrip: 0.3, headX: 0.09, headZ: -0.08, spineZ: -0.05 },
)
const d20Cup = arms(
  [-0.66, -0.47, 1.03, -0.39, 0.16, 1.86, 0.04, 0.13, -0.15],
  [-0.2, -0.13, -1.37, 0.64, -1.88, 0.37, -0.91, 0.16, 0.03],
  { rightGrip: 0.3, leftGrip: 0.3, headX: 0.1, spineZ: -0.05 },
)
const d20Wind = arms(
  [-0.56, -0.52, 0.93, -0.34, 0.18, 1.99, -0.06, 0.33, -0.03],
  [0.05, -0.32, -1.17, 0.92, -2.12, 0.69, -0.91, -0.13, 0],
  { rightGrip: 0.25, leftGrip: 0.25, headX: 0.02, chestX: -0.06, spineZ: -0.05 },
)
const d20Toss = arms(
  [-1.45, -0.47, 1.31, -0.48, 0.06, 0.93, -0.4, 0.14, 0.03],
  [-0.61, -1.2, -0.8, 1.11, -2.84, 2.24, -0.76, -0.16, -0.04],
  { rightGrip: 0.05, leftGrip: 0.05, chestX: 0.07, spineZ: -0.04 },
)
const potionShake = arms(
  [-0.6, 0.04, 1.06, -0.05, 1.58, 0.25, -0.63, -0.34, 0.17],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.6, headZ: -0.08, spineZ: -0.07 },
)
const potionSip = arms(
  [-0.37, 0.26, 0.78, 0.35, 2.41, -0.24, -0.9, -0.55, 0],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { leftGrip: 0.35, rightGrip: 0.6, headX: -0.06, spineZ: -0.06 },
)
const potionPower = arms(
  [-0.01, 0.08, 0.84, 0.26, 1.69, -0.32, -0.72, -0.06, 0.17],
  [-0.59, -0.03, -0.56, -0.18, -2.17, 0.06, 0.04, 0.1, 0.2],
  { rightGrip: 0.6, leftGrip: 1, headX: -0.05, chestX: -0.05, spineZ: -0.05 },
)

function cackle(pose: ArmPose, progress: number, amount: number): void {
  const laugh = amount * bell((progress - 0.5) / 0.4)
  pose.headX -= Math.abs(Math.sin(progress * Math.PI * 22)) ** 2 * 0.05 * laugh
  pose.spineZ += Math.sin(progress * Math.PI * 6) * 0.05 * amount
}

const GLANCE: Keyframes = [
  [0.14, 0],
  [0.24, 1],
  [0.34, 0.8],
  [0.46, 0],
]
/** Feels watched, turns, and there it is; the shiver ends in laughter. */
function getSpooked(pose: ArmPose, progress: number, amount: number): void {
  const look = sampleKeys(GLANCE, progress) * amount
  pose.headY -= look * 0.42
  pose.spineY -= look * 0.12
  const shiver = amount * bell((progress - 0.4) / 0.24)
  pose.spineZ += Math.sin(progress * Math.PI * 60) * 0.012 * shiver
  const giggle = amount * swell(progress, 0.74, 0.06)
  pose.headX += hop(progress * Math.PI * 16) * 0.05 * giggle
}

function shakeCup(pose: ArmPose, progress: number, amount: number): void {
  const shake = amount * bell((progress - 0.1) / 0.34)
  const beat = Math.sin(progress * Math.PI * 27)
  pose.rightLowerArm += beat * 0.06 * shake
  pose.leftLowerArm -= beat * 0.06 * shake
}

const SIP: Keyframes = [
  [0.42, 0],
  [0.5, 1],
  [0.6, 1],
  [0.66, 0],
]
function drinkUp(pose: ArmPose, progress: number, amount: number): void {
  const mix = Math.sin(progress * Math.PI * 26) * amount * bell((progress - 0.06) / 0.2)
  pose.rightHandX += mix * 0.12
  pose.headX -= sampleKeys(SIP, progress) * 0.1 * amount
  kneeBob(pose, hop((progress - 0.68) * Math.PI * 8) * amount * swell(progress, 0.68, 0.08))
}

export const SPOOKY_EMOTES = {
  // The lantern lights up and she pushes it at the glass.
  pumpkin: {
    seconds: 5.4,
    track: [
      [0.42, pumpkinHold],
      [0.53, pumpkinScare],
    ],
    life: cackle,
  },
  // A small ghost peeks over her shoulder and jumps at the viewer.
  ghost: {
    seconds: 6.4,
    track: [
      [0.3, ghostIdle],
      [0.4, ghostStartle],
      [0.62, ghostStartle],
      [0.74, ghostLaugh],
    ],
    life: getSpooked,
  },
  // Shakes the d20 in her hands and lets fate decide.
  d20: {
    seconds: 5,
    track: [
      [0.4, d20Cup],
      [0.48, d20Wind],
      [0.49, d20Wind],
      [0.58, d20Toss],
    ],
    life: shakeCup,
  },
  // Pulls the cork, drinks, and it works.
  potion: {
    seconds: 6,
    track: [
      [0.36, potionShake],
      [0.46, potionSip],
      [0.6, potionSip],
      [0.7, potionPower],
    ],
    life: drinkUp,
  },
} satisfies Record<string, EmoteMove>
