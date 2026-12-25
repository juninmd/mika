/** On stage: pictures, a duel, a dance and quiet moments. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const photoAim = arms(
  [-0.59, 0.51, 0.91, 0.15, 2.09, -0.27, -0.67, 0.01, -0.25],
  [-0.58, -0.53, -0.91, 0.02, -2.07, 0.17, -0.72, 0, 0.25],
  { rightGrip: 0.45, leftGrip: 0.45, headZ: -0.08, spineZ: -0.06 },
)
const photoShow = arms(
  [-0.84, 0.5, 1.19, -0.1, 1.14, 0.01, -0.91, 0.39, 0.29],
  [0.39, -0.59, -0.93, 0.54, -2.11, 1.01, -0.9, 0.1, -0.15],
  { rightGrip: 0.6, leftGrip: 0.4, headZ: -0.12, spineZ: -0.07 },
)
const lightSwordGuard = arms(
  [-0.23, 0.15, 1.11, 0.37, 1.58, -0.31, -0.9, -0.34, 0.57],
  [-0.41, -0.03, -1.33, 0.22, -1.23, -0.53, -0.29, -0.18, -0.35],
  { rightGrip: 1, leftGrip: 0.9, spineZ: -0.05, headX: 0.03 },
)
const lightSwordWind = arms(
  [-0.17, -0.2, -0.14, 0.66, 3.34, -1.32, -0.91, -0.57, -0.08],
  [0.28, 0.23, -0.92, 0.17, -1.76, -0.15, -0.69, 0.37, 0.13],
  { rightGrip: 1, leftGrip: 0.4, spineY: -0.16, chestX: -0.04, spineZ: -0.08 },
)
const lightSwordSlash = arms(
  [-0.71, -0.29, 1.82, 0.47, 3.99, -2.93, -0.91, -0.56, -0.25],
  [0.28, 0.2, -0.85, 0.19, -1.77, -0.15, -0.78, 0.35, 0.2],
  { rightGrip: 1, leftGrip: 0.4, spineY: 0.2, chestX: 0.08, spineZ: -0.03 },
)
const maracasMain = arms(
  [-0.36, 0.01, 1, 0, 1.75, 0.07, -0.65, -0.22, 0.06],
  [-0.2, -0.26, -0.96, 0.11, -1.76, 0.31, -0.6, 0.2, -0.04],
  { rightGrip: 0.9, leftGrip: 0.9, headZ: -0.04, spineZ: -0.05 },
)
const foldingFanOpen = arms(
  [-0.53, 0.08, 1.05, -0.18, 1.55, 0.36, -0.62, -0.3, 0.26],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.85, headZ: -0.05, spineZ: -0.07 },
)
const foldingFanHide = arms(
  [-0.36, 0.13, 1, 0.02, 1.89, 0.45, -0.82, -0.15, 0.3],
  [-0.19, 0.04, -0.96, 0.15, -1.84, -0.47, -0.72, 0.03, -0.53],
  { rightGrip: 0.85, leftGrip: 0.25, headX: 0.05, headZ: -0.1, spineZ: -0.08 },
)
const skyLanternHold = arms(
  [-0.14, 0.33, 1.23, 0.06, 1.63, -0.14, -0.9, -0.04, -0.06],
  [-0.27, 0.04, -1.25, 0.07, -1.63, -0.23, -0.9, 0.05, 0.05],
  { rightGrip: 0.12, leftGrip: 0.12, headX: 0.08, spineZ: -0.05 },
)
const skyLanternFree = arms(
  [-0.04, 0.94, 0.19, 0.62, 2.47, -1.65, -0.9, 0.16, -0.26],
  [-1.52, 0.06, -0.84, -0.81, -0.53, -1.49, -0.91, -0.29, 0.22],
  { rightGrip: 0.05, leftGrip: 0.05, headX: -0.2, chestX: -0.05, spineZ: -0.05 },
)
const butterflyMain = arms(
  [-0.68, 0.17, 0.94, 0.23, 1.61, -0.08, 0.52, 0.19, 0.34],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.2, headX: 0.02, headY: -0.1, headZ: -0.08, spineZ: -0.07 },
)
const butterflyAway = arms(
  [-1.11, 0.26, 0.7, 0.07, 1.36, 0, 0.44, -0.04, 0.06],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { leftGrip: 0.35, rightGrip: 0.05, headX: -0.16, headY: -0.1, spineZ: -0.08 },
)
const plushHugShow = arms(
  [-0.3, 0.39, 1.2, 0.03, 1.46, 0.02, -0.55, 0.1, -0.02],
  [-0.41, -0.11, -1.22, 0.36, -1.46, 0, -0.57, -0.11, 0.03],
  { rightGrip: 0.3, leftGrip: 0.3, headZ: -0.08, spineZ: -0.05 },
)
const plushHugHug = arms(
  [-0.35, 0.65, 1.05, -0.16, 1.48, 0.32, -0.8, -0.02, 0.75],
  [-0.46, -0.45, -1.23, 0.37, -1.21, -0.03, -0.71, -0.17, -0.9],
  {
    rightGrip: 0.25,
    leftGrip: 0.25,
    headX: 0.12,
    headZ: -0.14,
    leftShoulder: 0.08,
    rightShoulder: 0.08,
    spineZ: -0.05,
  },
)
const growFlowerPour = arms(
  [-1.37, -0.13, 0.75, -0.65, 0.23, 1.64, 0, -0.55, -0.13],
  [-0.54, 0.48, -1.1, -0.43, 0.09, -1.57, -0.4, -0.21, -0.01],
  { rightGrip: 0.85, leftGrip: 0.08, headX: 0.12, spineZ: -0.06 },
)
const growFlowerSmell = arms(
  [-0.66, -0.65, 0.32, -0.23, 0.43, 1.78, 0.21, -0.23, -0.31],
  [-0.62, 0.46, -0.9, -0.56, 0.2, -1.4, -0.45, 0.04, -0.18],
  { rightGrip: 0.35, leftGrip: 0.08, headX: 0.04, headZ: -0.1, spineZ: -0.06 },
)

const SHUTTER: Keyframes = [
  [0.33, 0],
  [0.355, 1],
  [0.4, 0],
]
/** One finger presses; the photo is shaken dry before it is shown. */
function snap(pose: ArmPose, progress: number, amount: number): void {
  pose.rightHandZ += sampleKeys(SHUTTER, progress) * 0.1
  pose.rightHandZ += Math.sin(progress * Math.PI * 26) * 0.12 * amount * bell((progress - 0.5) / 0.16)
}

/** A slow figure while the blade hums. */
function hum(pose: ArmPose, progress: number, amount: number): void {
  const ready = amount * bell((progress - 0.1) / 0.3)
  pose.rightLowerArmY += Math.sin(progress * Math.PI * 12) * 0.08 * ready
}

/** The hands alternate; hips and head answer on the beat. */
function shakeMaracas(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 18
  pose.rightLowerArm += Math.sin(beat) * 0.17 * amount
  pose.leftLowerArm += Math.sin(beat) * 0.17 * amount
  pose.rightHandX += Math.cos(beat) * 0.12 * amount
  pose.leftHandX -= Math.cos(beat) * 0.12 * amount
  pose.spineZ += Math.sin(beat / 2) * 0.07 * amount
  pose.headZ -= Math.sin(beat / 2) * 0.07 * amount
  kneeBob(pose, hop(beat / 2) * amount)
}

function wave(pose: ArmPose, progress: number, amount: number): void {
  const air = Math.sin(progress * Math.PI * 13) * amount * swell(progress, 0.42)
  pose.rightHandZ += air * 0.09
  pose.rightHandX += air * 0.07
  pose.spineZ += Math.sin(progress * Math.PI * 4) * 0.03 * amount
}

function follow(pose: ArmPose, progress: number, amount: number): void {
  const rising = amount * swell(progress, 0.5, 0.2)
  pose.headX -= rising * 0.08
  pose.headZ += Math.sin(progress * Math.PI * 3) * 0.03 * amount
}

/** Her eyes find it on the way in, then she holds quite still. */
function watchWings(pose: ArmPose, progress: number, amount: number): void {
  pose.headY += Math.sin(progress * Math.PI * 9) * 0.05 * amount * bell(progress / 0.36)
  pose.rightLowerArm += sampleKeys(LANDING, progress) * 0.05
}
const LANDING: Keyframes = [
  [0.31, 0],
  [0.35, -1],
  [0.44, 0],
]

function squeeze(pose: ArmPose, progress: number, amount: number): void {
  const hug = hop((progress - 0.42) * Math.PI * 5) * amount * swell(progress, 0.42, 0.08)
  pose.rightUpperArmX += hug * 0.035
  pose.leftUpperArmX += hug * 0.035
  pose.leftShoulder += hug * 0.05
  pose.rightShoulder += hug * 0.05
  pose.spineZ += Math.sin(progress * Math.PI * 6) * 0.05 * amount * swell(progress, 0.42, 0.08)
}

const TIP: Keyframes = [
  [0.22, 0],
  [0.31, 1],
  [0.45, 1],
  [0.52, 0],
]
function pour(pose: ArmPose, progress: number, amount: number): void {
  pose.rightHandX += sampleKeys(TIP, progress) * 0.12
  pose.headZ += Math.sin(progress * Math.PI * 4) * 0.03 * amount
}

export const STAGE_EMOTES = {
  // Looks through the camera, takes the picture, shows it.
  photo: {
    seconds: 5,
    track: [
      [0.44, photoAim],
      [0.58, photoShow],
    ],
    life: snap,
  },
  // Lights the blade, winds up and cuts the screen in two.
  'light-sword': {
    seconds: 5,
    track: [
      [0.32, lightSwordGuard],
      [0.45, lightSwordWind],
      [0.47, lightSwordWind],
      [0.58, lightSwordSlash],
    ],
    life: hum,
  },
  maracas: { seconds: 5.2, track: [[0, maracasMain]], life: shakeMaracas },
  // Opens the fan and hides a smile behind it.
  'folding-fan': {
    seconds: 5.6,
    track: [
      [0.34, foldingFanOpen],
      [0.48, foldingFanHide],
    ],
    life: wave,
  },
  // Lets a paper lantern go and watches it join the others.
  'sky-lantern': {
    seconds: 6.4,
    track: [
      [0.42, skyLanternHold],
      [0.56, skyLanternFree],
    ],
    life: follow,
  },
  // Holds out a finger; a butterfly rests on it and leaves.
  butterfly: {
    seconds: 6,
    track: [
      [0.52, butterflyMain],
      [0.66, butterflyAway],
    ],
    life: watchWings,
  },
  // Shows the bear, then will not let it go.
  'plush-hug': {
    seconds: 5.6,
    track: [
      [0.28, plushHugShow],
      [0.42, plushHugHug],
    ],
    life: squeeze,
  },
  // Waters a pot on her palm until it blooms.
  'grow-flower': {
    seconds: 6,
    track: [
      [0.48, growFlowerPour],
      [0.62, growFlowerSmell],
    ],
    life: pour,
  },
} satisfies Record<string, EmoteMove>
