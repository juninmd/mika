/** On the move: the taxi, the car, the bus and a jet. Arm angles are solved by IK: keep the nine of an arm together. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, during, type EmoteMove, kneeBob } from './emote-track'

const hailUp = arms(
  [-0.84, 0.63, -0.65, -0.39, 0.92, 0.04, -0.07, -0.27, -0.13],
  [-0.76, 0.55, -0.07, 0.42, -0.49, -1.61, -0.02, -0.52, 0.23],
  { rightGrip: 0.02, leftGrip: 0.3, headX: -0.05, headY: 0.18, headZ: 0.06, chestX: -0.04, spineZ: 0.02 },
)
const hailWhistle = arms(
  [-0.09, 0.74, 0.42, -0.02, 2.48, -0.41, -0.89, -0.09, -0.01],
  [-0.77, 0.53, -0.04, 0.4, -0.51, -1.68, 0, -0.52, 0.29],
  { rightGrip: 0.6, leftGrip: 0.3, headX: -0.05, headY: 0.18, chestX: -0.04, spineZ: -0.03 },
)
const hailGot = arms(
  [-1, -0.22, 0, -1.1, 0, 1.8, 0.09, -0.41, -0.05],
  [-0.23, 0.39, -0.21, -0.19, -0.6, -1.81, -0.03, -0.48, 0.41],
  { rightGrip: 1, rightThumb: 1, leftGrip: 0.3, headZ: -0.13, chestX: -0.03, spineZ: -0.09 },
)
const wheelMid = arms(
  [-0.39, 0.23, 1.07, -0.01, 1.57, -0.01, -0.15, -0.05, -0.56],
  [-0.54, 0.18, -1.2, -0.15, -1.47, -0.4, -0.09, -0.02, 0.39],
  { rightGrip: 0.9, leftGrip: 0.9, headX: -0.02, spineZ: -0.04 },
)
const wheelLeft = arms(
  [-0.48, 0.27, 0.97, 0.03, 1.74, 0.06, 0.11, -0.32, -0.46],
  [-0.53, 0.18, -1.23, -0.17, -1.17, -0.51, -0.32, -0.26, 0.45],
  { rightGrip: 0.9, leftGrip: 0.9, headY: 0.14, headZ: -0.1, spineZ: -0.11 },
)
const wheelRight = arms(
  [-0.41, 0.2, 1.19, -0.08, 1.32, 0.14, -0.4, 0.23, -0.59],
  [-0.69, 0.24, -1.05, 0.01, -1.69, -0.47, 0.06, 0.19, 0.35],
  { rightGrip: 0.9, leftGrip: 0.9, headY: -0.14, headZ: 0.12, spineZ: 0.04 },
)
const wheelWave = arms(
  [-0.92, 0.24, 0.34, -0.2, 1.57, -0.22, 0.37, -0.11, -0.37],
  [-0.54, 0.18, -1.2, -0.15, -1.47, -0.4, -0.09, -0.02, 0.39],
  { rightGrip: 0.02, leftGrip: 0.9, headZ: -0.1, spineZ: -0.07 },
)
const strapRide = arms(
  [-0.93, 0.58, -0.37, 0.12, 1.31, -0.62, 0.02, -0.43, -0.1],
  [-0.86, 0.33, -0.67, -0.68, -0.77, -1.65, 0.02, -0.11, -0.38],
  { rightGrip: 0.95, leftGrip: 0.55, headX: 0.18, headY: 0.06, spineZ: -0.04 },
)
const strapJolt = arms(
  [-0.77, 0.75, -0.76, 0.07, 1.41, -0.7, 0.07, -0.44, -0.08],
  [-0.9, 0.51, -0.35, -0.98, -0.52, -1.25, -0.12, -0.01, -1],
  { rightGrip: 0.95, leftGrip: 0.55, headX: -0.06, headY: 0.06, headZ: 0.1, chestX: 0.06, spineZ: 0.13 },
)
const jetSalute = arms(
  [-0.91, 0.14, -0.14, 0.69, 2.33, -0.99, -0.27, 0.31, 0.42],
  [-0.55, 0.34, -0.78, -0.6, -0.77, -1.27, 0.06, -0.18, 0.1],
  { rightGrip: 0, leftGrip: 0.85, headX: -0.03, spineZ: -0.05 },
)
const jetLevel = arms(
  [-0.62, -0.26, 1, -0.59, 1.13, 1.49, -0.02, 0.08, -0.39],
  [-0.56, 0.24, -0.81, -0.55, -0.84, -1.15, -0.06, -0.22, 0.09],
  { rightGrip: 0.95, leftGrip: 0.85, headX: 0.02, chestX: 0.03, spineZ: -0.04 },
)
const jetLeft = arms(
  [-0.57, -0.06, 1.08, -0.53, 1.17, 1.33, 0.11, -0.09, -0.46],
  [-0.58, 0.23, -0.8, -0.56, -0.95, -1.22, -0.05, -0.12, 0.15],
  { rightGrip: 0.95, leftGrip: 0.85, headY: 0.14, headZ: 0.06, spineZ: -0.17 },
)
const jetRight = arms(
  [-0.65, -0.34, 0.91, -0.62, 0.94, 1.51, -0.12, 0.16, -0.3],
  [-0.56, 0.12, -0.95, -0.55, -0.57, -0.82, 0, -0.27, -0.03],
  { rightGrip: 0.95, leftGrip: 0.85, headY: -0.14, headZ: -0.02, spineZ: 0.1 },
)

/** Waves the arm at the end of the street, then whistles from the chest. */
function flagDown(pose: ArmPose, progress: number, amount: number): void {
  const wave = during(progress, 0.22, 0.4) * amount
  pose.rightLowerArm += Math.sin(progress * Math.PI * 24) * 0.16 * wave
  pose.rightHandZ += Math.sin(progress * Math.PI * 24 - 0.5) * 0.22 * wave
  pose.hipsY += wave * 0.012
  pose.chestX -= bell((progress - 0.46) / 0.1) * 0.05 * amount
  kneeBob(pose, bell((progress - 0.64) / 0.12) * 0.9 * amount)
}

/** The road under her: small bumps, and the body late in every curve. */
function onTheRoad(pose: ArmPose, progress: number, amount: number): void {
  const bump = hop(progress * Math.PI * 17) * amount
  pose.hipsY -= bump * 0.006
  pose.headX += bump * 0.025
  pose.headZ += Math.sin(progress * Math.PI * 9) * 0.02 * amount
  pose.rightHandZ += Math.sin(progress * Math.PI * 30) * 0.3 * during(progress, 0.68, 0.84) * amount
}

/** Hangs from the strap; the brake throws her forward and back. */
function standInBus(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin(progress * Math.PI * 7) * amount
  pose.spineZ += sway * 0.035
  pose.headZ -= sway * 0.05
  const brake = bell((progress - 0.5) / 0.14) * amount
  pose.headX -= brake * 0.08
  kneeBob(pose, hop(progress * Math.PI * 15) * 0.25 * amount + brake)
}

/** Pressed into the seat in the turns, with the engine trembling under her. */
function inTheCockpit(pose: ArmPose, progress: number, amount: number): void {
  const tremble = Math.sin(progress * Math.PI * 110) * amount
  pose.headZ += tremble * 0.005
  pose.hipsY += tremble * 0.0012
  const turn = (bell((progress - 0.4) / 0.18) + bell((progress - 0.56) / 0.18)) * amount
  pose.chestX += turn * 0.05
}

export const DAILY_RIDE_EMOTES = {
  'hail-taxi': {
    seconds: 6.6,
    track: [
      [0.24, hailUp],
      [0.38, hailUp],
      [0.47, hailWhistle],
      [0.53, hailWhistle],
      [0.66, hailGot],
    ],
    life: flagDown,
  },
  'drive-car': {
    seconds: 7,
    track: [
      [0.24, wheelMid],
      [0.36, wheelLeft],
      [0.43, wheelLeft],
      [0.56, wheelRight],
      [0.62, wheelRight],
      [0.7, wheelWave],
    ],
    life: onTheRoad,
  },
  'bus-ride': {
    seconds: 6.8,
    track: [
      [0.24, strapRide],
      [0.49, strapRide],
      [0.56, strapJolt],
      [0.66, strapRide],
    ],
    life: standInBus,
  },
  // A salute to the tower, a hard left, a hard right, and level again.
  'fighter-jet': {
    seconds: 7,
    track: [
      [0.23, jetSalute],
      [0.31, jetSalute],
      [0.43, jetLevel],
      [0.5, jetLeft],
      [0.53, jetLeft],
      [0.65, jetRight],
      [0.69, jetRight],
      [0.8, jetLevel],
    ],
    life: inTheCockpit,
  },
} satisfies Record<string, EmoteMove>
