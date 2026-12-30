/** Sleep, in its three acts: the nap, the night and the morning. Arm angles are solved by IK. */
import type { ArmPose } from '../vrm-body-rig'
import { bell } from '../vrm-keyframes'
import { arms, during, type EmoteMove } from './emote-track'

const wakeLie = arms(
  [-0.69, -0.04, 0.61, 0.23, 0.64, 1.07, 0.12, 0.44, 0.57],
  [0.25, -0.72, -0.47, -0.53, -0.66, -0.7, -0.13, -0.56, -0.64],
  { rightGrip: 0.25, leftGrip: 0.25, headX: 0.04, headZ: 0.26, spineZ: -0.03 },
)
const wakeRub = arms(
  [-1.25, 0.51, 0.04, -1.11, -0.03, 2.15, -0.65, 0.57, 0.26],
  [0.23, -0.63, -0.46, -0.55, -0.69, -0.73, -0.14, -0.55, -0.7],
  { rightGrip: 0.85, leftGrip: 0.25, headX: 0.08, headZ: 0.12, spineZ: -0.04 },
)
const wakeStretch = arms(
  [-0.86, 0.57, -0.62, -0.52, 0.75, 0.04, 0.05, 0.15, -0.16],
  [-0.94, -0.48, 0.39, -0.26, -0.82, 0.18, -0.08, -0.21, 0.16],
  { rightGrip: 0.6, leftGrip: 0.6, headX: -0.14, headZ: -0.06, chestX: -0.1, spineZ: -0.05 },
)
const bedYawn = arms(
  [-0.98, 0.41, -0.18, -0.76, 1.4, 0.14, 0.28, -0.02, -0.09],
  [-0.93, -0.06, -1.09, -1.1, -0.06, -2.22, 0.03, -0.09, -0.08],
  { rightGrip: 0.7, leftGrip: 0.15, headX: -0.1, headZ: 0.05, chestX: -0.06, spineZ: -0.02 },
)
const bedCheek = arms(
  [-0.63, 0.27, 1.16, -0.12, 2.6, -0.26, -0.29, 0.57, 0.31],
  [-0.19, -1.2, -0.7, -0.16, -2.21, 0.02, -0.18, -0.18, 0.65],
  { rightGrip: 0.12, leftGrip: 0.12, headX: 0.05, headZ: 0.36, chestX: 0.03, spineZ: -0.02 },
)
const napLap = arms(
  [1.18, 0.64, -0.68, 1.08, 1.38, -1.41, -0.01, 0.2, -0.69],
  [0.68, -0.83, 0.3, 1.1, -1.27, 1.03, -0.07, -0.31, 0.65],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.25,
    leftGrip: 0.25,
    headX: 0.2,
    headZ: 0.1,
    chestX: 0.04,
    spineZ: -0.05,
  },
)
const napJerk = arms(
  [1.03, 0.75, -0.15, 0.75, 1.17, -1.74, 0.14, -0.19, -0.74],
  [0.73, -0.71, -0.09, 0.78, -1.13, 1.5, 0.05, 0.05, 0.8],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.1,
    leftGrip: 0.1,
    headX: -0.1,
    headY: 0.16,
    headZ: -0.05,
    chestX: -0.05,
    spineZ: -0.05,
    leftShoulder: 0.08,
    rightShoulder: 0.08,
  },
)
const napCheek = arms(
  [0.01, 0.21, 0.24, -0.07, 2.6, -0.31, 0.6, 0.58, -1],
  [0.69, -0.87, 0.3, 1.1, -1.23, 1.01, -0.11, -0.34, 0.72],
  {
    hipsY: -0.42,
    leftUpperLegX: -1.45,
    rightUpperLegX: -1.45,
    leftLowerLegX: 1.5,
    rightLowerLegX: 1.5,
    rightGrip: 0.35,
    leftGrip: 0.25,
    headX: 0.12,
    headZ: 0.34,
    chestX: 0.05,
    spineZ: 0.05,
  },
)

/** Deep, slow breath: the chest rises for longer than a waking one. */
const sleepBreath = (pose: ArmPose, time: number, depth: number): void => {
  const breath = Math.sin(time * 2.1)
  pose.chestX -= breath * 0.025 * depth
  pose.headX += breath * 0.02 * depth
  pose.leftShoulder += breath * 0.018 * depth
  pose.rightShoulder += breath * 0.018 * depth
}

function wakes(pose: ArmPose, progress: number, amount: number): void {
  sleepBreath(pose, progress * 7.4, (1 - during(progress, 0.36, 1)) * amount)
  const rub = Math.sin(progress * Math.PI * 34) * during(progress, 0.42, 0.56) * amount
  pose.rightHandZ += rub * 0.1
  pose.headZ += rub * 0.012
  // The stretch trembles at its longest.
  const reach = during(progress, 0.6, 0.8) * amount
  pose.spineZ += Math.sin(progress * Math.PI * 8) * 0.04 * reach
  pose.headZ += Math.sin(progress * Math.PI * 80) * 0.006 * reach
}

function sleeps(pose: ArmPose, progress: number, amount: number): void {
  const yawn = bell((progress - 0.2) / 0.16) * amount
  pose.headX -= yawn * 0.08
  pose.chestX -= yawn * 0.04
  sleepBreath(pose, progress * 8, during(progress, 0.42, 1) * amount)
}

/** Her head sinks bit by bit until the thud of the book, and then all over again. */
function nodsOff(pose: ArmPose, progress: number, amount: number): void {
  const sink = bell((progress - 0.27) / 0.2) * amount
  pose.headX += sink * 0.16
  pose.headZ += sink * 0.1
  sleepBreath(pose, progress * 8, during(progress, 0.6, 1) * amount)
}

export const DAILY_REST_EMOTES = {
  'wake-up': {
    seconds: 7.4,
    track: [
      [0.2, wakeLie],
      [0.36, wakeLie],
      [0.44, wakeRub],
      [0.54, wakeRub],
      [0.66, wakeStretch],
    ],
    life: wakes,
  },
  nap: {
    seconds: 8,
    track: [
      [0.3, napLap],
      [0.42, napLap],
      [0.46, napJerk],
      [0.53, napJerk],
      [0.65, napCheek],
    ],
    life: nodsOff,
  },
  bedtime: {
    seconds: 8,
    track: [
      [0.22, bedYawn],
      [0.32, bedYawn],
      [0.46, bedCheek],
    ],
    life: sleeps,
  },
} satisfies Record<string, EmoteMove>
