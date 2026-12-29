/** Her morning, from the alarm clock to the toast. Arm angles are solved by IK: keep the nine of an arm together. */
import { ALARM, TOAST_POP } from '../props/models-daily-morning'
import { SPRITZ } from '../props/models-daily-vanity'
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const alarmDoze = arms(
  [0.67, 0.75, 0.09, -0.99, -0.18, 1.01, -0.11, -0.04, -0.13],
  [-0.65, 0.45, -0.68, -0.51, 0.57, -1.62, -0.08, 0.07, -0.22],
  { rightGrip: 0.3, leftGrip: 0.1, headX: 0.34, headZ: 0.2, chestX: 0.07, spineZ: -0.06 },
)
const alarmRaise = arms(
  [-0.21, 0.63, 0.1, -0.92, 1.51, 0.65, 0.09, 0.12, 0.07],
  [-0.65, 0.45, -0.68, -0.51, 0.57, -1.62, -0.08, 0.07, -0.22],
  { rightGrip: 0.05, leftGrip: 0.1, headX: 0.26, headZ: 0.16, chestX: 0.03, spineZ: -0.06 },
)
const alarmSmack = arms(
  [-0.89, 1.21, 0.79, -0.93, 1.57, 0.97, 0.2, -0.27, 0.21],
  [-0.65, 0.45, -0.68, -0.51, 0.57, -1.62, -0.08, 0.07, -0.22],
  { rightGrip: 0.05, leftGrip: 0.1, headX: 0.3, headZ: 0.14, chestX: 0.09, spineZ: -0.05 },
)
const alarmStretch = arms(
  [-0.89, 0.47, -0.61, -0.72, 1.07, 0.12, 0.06, 0, 0.02],
  [-0.75, 0.59, -0.81, -0.63, 0.39, -0.8, -0.2, 0.19, -0.58],
  { rightGrip: 0.7, leftGrip: 0.1, headX: -0.14, headZ: -0.1, chestX: -0.09, spineZ: 0.02 },
)
const scrubBack = arms(
  [-1.04, 0.44, 0.09, -0.19, 2.13, -0.53, -0.81, -0.12, -0.29],
  [-0.98, -0.41, -0.31, 0.31, -2.34, 0.69, -0.37, -0.05, 0.38],
  { rightGrip: 0.3, leftGrip: 0.3, headX: 0.1, headZ: 0.09, spineZ: -0.04 },
)
const scrubFront = arms(
  [-0.81, 0.56, 0.21, -0.13, 2.18, -0.51, -0.52, -0.01, -0.33],
  [-1.06, -0.28, -0.08, -0.05, -2.21, 0.58, -0.8, -0.03, 0.37],
  { rightGrip: 0.3, leftGrip: 0.3, headX: 0.1, headZ: -0.09, spineZ: -0.06 },
)
const rinse = arms(
  [-0.91, -0.35, 0.55, -1.02, -0.07, 1.75, -0.38, 0.36, -0.57],
  [-0.92, 0.36, -0.52, -1.01, 0.1, -1.53, -0.52, -0.26, 0.39],
  { rightGrip: 0.05, leftGrip: 0.05, headX: -0.24, chestX: -0.07, spineZ: -0.04 },
)
const brushShow = arms(
  [-1, -0.06, 0.13, -1.1, 0.28, 1.8, 0.06, -0.57, 0.51],
  [-0.56, 0.37, -0.7, -0.85, -0.83, -1.67, 0, -0.05, 0.04],
  { rightGrip: 0.85, leftGrip: 0.6, headZ: -0.06, spineZ: -0.06 },
)
const brushTeeth = arms(
  [-1.04, 0.06, -0.26, -1.1, 0, 2.22, -0.05, -0.52, 0.76],
  [-0.56, 0.38, -0.71, -0.85, -0.84, -1.66, 0, -0.05, 0.04],
  { rightGrip: 0.85, leftGrip: 0.6, headX: 0.03, headZ: 0.05, spineZ: -0.05 },
)
const brushDone = arms(
  [-1.03, 0.08, -0.16, -1.1, 0.03, 1.51, -0.15, -0.47, 0.63],
  [-0.62, 0.37, -0.66, -0.87, -0.8, -1.7, 0, 0.02, 0.03],
  { rightGrip: 0.85, leftGrip: 0.6, headX: -0.05, headZ: -0.12, chestX: -0.05, spineZ: -0.08 },
)
const combTop = arms(
  [-1.12, -0.08, -0.96, -1.1, -0.02, 1.99, -0.67, -0.53, 0.67],
  [-0.95, 0.19, -0.54, -0.85, -0.5, -1.64, 0.02, 0.23, -0.03],
  { rightGrip: 0.85, leftGrip: 0.85, headZ: 0.12, headY: 0.12, spineZ: -0.06 },
)
const combLow = arms(
  [-1.02, -0.58, -0.15, -0.57, 0.46, 2.12, 0.07, -0.18, 0.26],
  [-0.96, 0.17, -0.52, -0.82, -0.48, -1.64, 0.01, 0.21, -0.02],
  { rightGrip: 0.85, leftGrip: 0.85, headZ: 0.07, headY: 0.12, spineZ: -0.06 },
)
const combAway = arms(
  [-1.02, -0.34, -0.1, -0.93, 0.2, 1.71, -0.08, -0.34, 0.48],
  [-0.95, 0.19, -0.54, -0.85, -0.5, -1.64, 0.02, 0.23, -0.03],
  { rightGrip: 0.85, leftGrip: 0.85, headZ: 0.09, headY: 0.12, spineZ: -0.06 },
)
const dryHigh = arms(
  [-1.02, 0.13, -0.39, -1.1, 0.35, 1.12, -0.88, -0.57, 1.01],
  [-1.08, -0.33, -0.41, 0.02, -2.48, 0.43, -0.58, 0.3, 0.52],
  { rightGrip: 0.85, leftGrip: 0.2, headZ: 0.12, headX: 0.04, spineZ: -0.05 },
)
const dryLow = arms(
  [-0.93, -0.17, -0.01, -0.99, 0.47, 1.36, -0.43, -0.37, 1.01],
  [-0.9, 0.1, -0.62, 0.16, -2.59, 0.41, -0.5, -0.02, 0.06],
  { rightGrip: 0.85, leftGrip: 0.2, headZ: 0.05, headX: 0.04, spineZ: -0.07 },
)
const lipOpen = arms(
  [-0.97, -0.14, 0.24, -1.05, 0.46, 1.83, 0.04, -0.5, 0.62],
  [-0.83, 0.3, -1.01, -0.9, -0.03, -1.35, 0.02, -0.43, -0.88],
  { rightGrip: 0.75, leftGrip: 0.45, headZ: -0.05, headY: 0.1, spineZ: -0.05 },
)
const lipPaint = arms(
  [-1.08, 0.34, 0.04, -1.1, 0, 2.21, 0.06, -0.54, 0.47],
  [-0.83, 0.3, -1.01, -0.9, -0.03, -1.35, 0.02, -0.43, -0.88],
  { rightGrip: 0.75, leftGrip: 0.45, headX: -0.05, headY: 0.1, headZ: 0.05, spineZ: -0.05 },
)
const lipSmack = arms(
  [-0.99, -0.31, 0.09, -1.1, 0.33, 1.75, 0, -0.34, 0.8],
  [-0.67, 0.42, -0.84, -0.98, -0.03, -1.26, 0, -0.38, -1.01],
  { rightGrip: 0.75, leftGrip: 0.45, headX: 0.02, headZ: -0.14, chestX: 0.04, spineZ: -0.09 },
)
const spritzNeck = arms(
  [-1, -0.04, 0.2, -1.1, 0, 1.54, 0, -0.51, 1.01],
  [-0.8, 0.51, -0.01, 0.41, -0.52, -1.73, 0.02, -0.52, 0.36],
  { rightGrip: 0.8, leftGrip: 0.3, headZ: -0.16, headY: 0.14, spineZ: -0.06 },
)
const spritzAir = arms(
  [-1.09, 0.56, 0.1, -1.1, 0.17, 0.93, -0.57, -0.57, 1.01],
  [-0.8, 0.52, -0.01, 0.4, -0.52, -1.72, 0.01, -0.49, 0.34],
  { rightGrip: 0.8, leftGrip: 0.3, headX: -0.12, headZ: -0.04, chestX: -0.05, spineZ: -0.05 },
)
const scentWaft = arms(
  [-0.68, -0.51, 0.45, -0.82, 0.46, 1.47, 0.27, 0.03, 0.45],
  [-1.01, 0.08, -0.53, -0.78, -0.03, -1.91, -0.04, -0.29, -0.54],
  { rightGrip: 0.8, leftGrip: 0.05, headX: -0.1, headZ: 0.12, chestX: -0.04, spineZ: -0.08 },
)
const toastWait = arms(
  [-0.44, -0.46, 0.89, -0.72, 1.1, 1.49, 0.01, 0.17, -0.22],
  [-0.57, 0.56, -0.82, -0.44, -0.92, -1.34, 0.08, -0.23, 0.14],
  { rightGrip: 0.25, leftGrip: 0.25, headX: 0.2, headZ: 0.06, chestX: 0.04, spineZ: -0.05 },
)
const toastPop = arms(
  [-0.32, -0.26, 0.96, -0.59, 0.91, 1.15, 0.11, 0.22, -0.22],
  [-0.48, 0.41, -0.91, -0.31, -0.73, -1.06, 0.14, -0.3, 0.14],
  { rightGrip: 0.25, leftGrip: 0.25, headX: -0.18, chestX: -0.05, spineZ: -0.05 },
)
const toastMunch = arms(
  [-0.21, -0.25, 0.98, -0.68, 0.97, 1.19, 0.09, 0.28, -0.2],
  [-0.36, 0.39, -0.92, -0.44, -0.83, -1.14, 0.13, -0.33, 0.15],
  { rightGrip: 0.25, leftGrip: 0.25, headX: 0.03, headZ: -0.1, spineZ: -0.07 },
)

/** Nods off over the clock, jumps when it rings, and stretches once it is quiet. */
function wakeUp(pose: ArmPose, progress: number, amount: number): void {
  pose.headX += bell((progress - 0.14) / 0.3) * 0.12 * amount
  const startled = during(progress, ALARM.rings, ALARM.hit + 0.02) * amount
  pose.headZ += Math.sin(progress * Math.PI * 70) * 0.012 * startled
  pose.leftShoulder += 0.08 * startled
  pose.rightShoulder += 0.08 * startled
  pose.spineZ += Math.sin(progress * Math.PI * 3) * 0.03 * amount
}

/** Fingers in the foam, hips following. */
function scrub(pose: ArmPose, progress: number, amount: number): void {
  const rub = during(progress, 0.2, 0.62) * amount
  const beat = progress * Math.PI * 34
  pose.rightHandX += Math.sin(beat) * 0.16 * rub
  pose.leftHandX -= Math.sin(beat) * 0.16 * rub
  pose.rightLowerArm += Math.cos(beat) * 0.05 * rub
  pose.leftLowerArm += Math.cos(beat) * 0.05 * rub
  pose.spineZ += Math.sin(progress * Math.PI * 9) * 0.035 * amount
  kneeBob(pose, hop(progress * Math.PI * 9) * 0.7 * amount)
}

function brushing(pose: ArmPose, progress: number, amount: number): void {
  const rub = during(progress, 0.32, 0.66) * amount
  const beat = progress * Math.PI * 44
  pose.rightLowerArmY += Math.sin(beat) * 0.055 * rub
  pose.rightHandY += Math.sin(beat) * 0.09 * rub
  pose.headZ += Math.sin(beat / 6) * 0.05 * rub
  kneeBob(pose, hop(beat / 6) * 0.6 * rub)
}

/** Her head gives a little to every stroke. */
function combing(pose: ArmPose, progress: number, amount: number): void {
  pose.headZ += (bell((progress - 0.3) / 0.16) + bell((progress - 0.58) / 0.16)) * 0.05 * amount
  pose.spineZ += Math.sin(progress * Math.PI * 4) * 0.02 * amount
}

/** The other hand shakes the hair loose in the warm air. */
function blowDry(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 26
  pose.leftHandX += Math.sin(beat) * 0.2 * amount
  pose.leftLowerArm += Math.sin(beat) * 0.05 * amount
  pose.rightHandZ += Math.sin(progress * Math.PI * 14) * 0.08 * amount
  pose.spineZ += Math.sin(progress * Math.PI * 6) * 0.04 * amount
}

function paintLips(pose: ArmPose, progress: number, amount: number): void {
  const rub = during(progress, 0.4, 0.58) * amount
  pose.rightHandY += Math.sin(progress * Math.PI * 26) * 0.09 * rub
  pose.headX -= bell((progress - 0.66) / 0.08) * 0.04 * amount
}

/** Breathes the scent in and floats up on it. */
function savourScent(pose: ArmPose, progress: number, amount: number): void {
  pose.rightGrip += SPRITZ.reduce((sum, at) => sum + bell((progress - at + 0.025) / 0.05), 0) * 0.2 * amount
  pose.chestX -= bell((progress - 0.62) / 0.3) * 0.06 * amount
  const fan = during(progress, 0.64, 0.86) * amount
  pose.leftHandX += Math.sin(progress * Math.PI * 24) * 0.22 * fan
  pose.spineZ += Math.sin(progress * Math.PI * 4) * 0.025 * amount
}

/** Leans closer and closer, jumps when it pops, and chews with her whole body. */
function toastWatch(pose: ArmPose, progress: number, amount: number): void {
  pose.chestX += bell((progress - 0.2) / 0.36) * 0.05 * amount
  kneeBob(pose, bell((progress - TOAST_POP + 0.03) / 0.12) * 0.9 * amount)
  const chew = during(progress, 0.62, 0.92) * amount
  pose.headX += hop(progress * Math.PI * 22) * 0.04 * chew
  pose.headZ += Math.sin(progress * Math.PI * 16) * 0.05 * chew
  kneeBob(pose, hop(progress * Math.PI * 16) * 0.5 * chew)
}

export const DAILY_MORNING_EMOTES = {
  // It rings in her hand; she finds it by ear, slaps it quiet and stretches.
  'alarm-clock': {
    seconds: 6.6,
    track: [
      [0.2, alarmDoze],
      [0.38, alarmDoze],
      [0.47, alarmRaise],
      [ALARM.hit, alarmSmack],
      [0.6, alarmSmack],
      [0.74, alarmStretch],
    ],
    life: wakeUp,
  },
  shower: {
    seconds: 6.8,
    track: [
      [0.24, scrubBack],
      [0.34, scrubFront],
      [0.44, scrubBack],
      [0.54, scrubFront],
      [0.67, rinse],
    ],
    life: scrub,
  },
  'brush-teeth': {
    seconds: 6.4,
    track: [
      [0.23, brushShow],
      [0.32, brushTeeth],
      [0.64, brushTeeth],
      [0.75, brushDone],
    ],
    life: brushing,
  },
  'comb-hair': {
    seconds: 7,
    track: [
      [0.3, combTop],
      [0.42, combLow],
      [0.48, combAway],
      [0.58, combTop],
      [0.7, combLow],
      [0.78, combAway],
    ],
    life: combing,
  },
  'hair-dryer': {
    seconds: 6.4,
    track: [
      [0.3, dryHigh],
      [0.42, dryLow],
      [0.54, dryHigh],
      [0.66, dryLow],
    ],
    life: blowDry,
  },
  lipstick: {
    seconds: 6.2,
    track: [
      [0.26, lipOpen],
      [0.31, lipOpen],
      [0.41, lipPaint],
      [0.56, lipPaint],
      [0.66, lipSmack],
    ],
    life: paintLips,
  },
  // Neck first, then a cloud in front of her to walk her nose through.
  perfume: {
    seconds: 6.6,
    track: [
      [0.27, spritzNeck],
      [0.44, spritzNeck],
      [0.53, spritzAir],
      [0.59, spritzAir],
      [0.7, scentWaft],
    ],
    life: savourScent,
  },
  // The slice flies out of the slot and into her mouth.
  toaster: {
    seconds: 6.4,
    track: [
      [0.24, toastWait],
      [TOAST_POP - 0.01, toastWait],
      [TOAST_POP + 0.06, toastPop],
      [0.54, toastPop],
      [0.63, toastMunch],
    ],
    life: toastWatch,
  },
} satisfies Record<string, EmoteMove>
