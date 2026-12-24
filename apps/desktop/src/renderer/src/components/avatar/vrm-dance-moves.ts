/**
 * Dances of the emote wheel: base pose + rhythm of each, in one place. Same contract as
 * `vrm-body-moves.ts`: `amount` is the action envelope and nothing here allocates per frame.
 *
 * Forearm channels: with the upper arm hanging, `lowerArmX` = ∓π/2 turns the palm up and `lowerArm`
 * becomes the elbow flexion that lifts the hand in front of the body.
 */
import type { VrmBodyAction } from '@mika/sdk/contracts'
import type { Performance } from './vrm-body-moves'
import type { ArmPose } from './vrm-body-rig'
import { hop, type Keyframes, sampleKeys } from './vrm-keyframes'

type DanceName = Extract<
  VrmBodyAction,
  'six-seven' | 'floss' | 'orange-justice' | 'groove' | 'dab' | 'robot' | 'disco' | 'air-guitar'
>

/** Knees and hips dropping on the beat; small on purpose, a deep bend pushes the thighs through the skirt. */
function addKneeBob(pose: ArmPose, bob: number): void {
  pose.leftUpperLegX -= bob * 0.09
  pose.rightUpperLegX -= bob * 0.09
  pose.leftLowerLegX += bob * 0.15
  pose.rightLowerLegX += bob * 0.15
  pose.hipsY -= bob * 0.025
}

export const DANCE_POSES: Record<DanceName, Partial<ArmPose>> = {
  // Dances sway around a centred torso, not the resting contrapposto lean (`spineZ: 0`).
  // Elbows at the waist, forearms forward, palms up: the two hands weigh "six" against "seven".
  'six-seven': {
    spineZ: 0,
    leftUpperArm: -1.22,
    rightUpperArm: 1.22,
    leftUpperArmX: -0.12,
    rightUpperArmX: -0.12,
    leftLowerArmX: -1.75,
    rightLowerArmX: -1.75,
    leftLowerArmY: 0,
    rightLowerArmY: 0,
    leftLowerArm: -1.5,
    rightLowerArm: 1.5,
    leftHandX: 0,
    rightHandX: 0,
    leftHandZ: 0.1,
    rightHandZ: -0.1,
    leftGrip: 0,
    rightGrip: 0,
    headX: -0.03,
  },
  floss: {
    spineZ: 0,
    leftUpperArm: -1.08,
    rightUpperArm: 1.08,
    leftLowerArm: 0,
    rightLowerArm: 0,
    leftLowerArmY: -0.12,
    rightLowerArmY: 0.12,
    leftUpperArmX: -0.36,
    rightUpperArmX: -0.36,
    leftHandZ: 0,
    rightHandZ: 0,
    leftGrip: 0.95,
    rightGrip: 0.95,
    headX: -0.02,
  },
  'orange-justice': {
    spineZ: 0,
    leftUpperArm: -0.52,
    rightUpperArm: 0.52,
    leftLowerArm: 1.08,
    rightLowerArm: -1.08,
    leftLowerArmY: -0.35,
    rightLowerArmY: 0.35,
    leftUpperArmX: -0.28,
    rightUpperArmX: -0.28,
    leftGrip: 0.18,
    rightGrip: 0.18,
    leftUpperLegX: -0.16,
    rightUpperLegX: -0.16,
    leftLowerLegX: 0.24,
    rightLowerLegX: 0.24,
    hipsY: -0.04,
    chestX: -0.035,
  },
  groove: {
    spineZ: 0,
    leftUpperArm: -1.12,
    rightUpperArm: 1.12,
    leftUpperArmX: -0.1,
    rightUpperArmX: -0.1,
    leftLowerArmX: -0.9,
    rightLowerArmX: -0.9,
    leftLowerArmY: 0,
    rightLowerArmY: 0,
    leftLowerArm: -1.75,
    rightLowerArm: 1.75,
    leftGrip: 0.9,
    rightGrip: 0.9,
  },
  // Face into the crook of the left elbow, right arm shot up and out in line with the lean.
  dab: {
    spineZ: 0.1,
    leftUpperArm: -0.9,
    leftUpperArmX: -1.9,
    leftLowerArm: -1.9,
    leftLowerArmY: -0.4,
    leftGrip: 0.5,
    rightUpperArm: -0.72,
    rightUpperArmX: -0.3,
    rightLowerArm: 0,
    rightLowerArmY: 0.05,
    rightHandZ: 0,
    rightGrip: 0.1,
    headX: 0.3,
    headY: 0.35,
    headZ: -0.12,
    chestX: 0.06,
  },
  // Upper arms locked out to the sides; `addRobot` swings each forearm up and down like a hinge.
  robot: {
    spineZ: 0,
    leftUpperArm: -0.12,
    rightUpperArm: 0.12,
    leftUpperArmX: 0,
    rightUpperArmX: 0,
    leftLowerArm: 0,
    rightLowerArm: 0,
    leftLowerArmY: 0,
    rightLowerArmY: 0,
    leftHandX: 0,
    rightHandX: 0,
    leftHandZ: 0,
    rightHandZ: 0,
    leftGrip: 0,
    rightGrip: 0,
    headZ: 0,
  },
  // Left hand on the hip; the right arm travels between the sky and the opposite hip.
  disco: {
    spineZ: 0,
    leftUpperArm: -0.95,
    leftUpperArmX: 0.25,
    leftLowerArm: -1.75,
    leftLowerArmY: 0.1,
    leftGrip: 0.5,
    rightUpperArm: 0.12,
    rightUpperArmX: -0.75,
    rightLowerArm: 0,
    rightLowerArmY: 0.1,
    rightHandZ: 0,
    rightGrip: 0.8,
    rightPeace: 0.6,
  },
  // Left hand up the neck, right hand strumming at the belly, leaning back into the solo.
  'air-guitar': {
    spineZ: -0.08,
    leftUpperArm: -0.95,
    leftUpperArmX: -0.55,
    leftLowerArm: 1.75,
    leftLowerArmY: -0.5,
    leftGrip: 0.65,
    rightUpperArm: 1.05,
    rightUpperArmX: -0.1,
    rightLowerArmX: -0.75,
    rightLowerArm: 1.7,
    rightLowerArmY: 0,
    rightGrip: 0.7,
    chestX: -0.08,
    headX: 0.05,
  },
}

/** Four full weighings: one hand up while the other comes down, never both together. */
function addSixSeven(pose: ArmPose, progress: number, amount: number): void {
  const beat = Math.sin(progress * Math.PI * 10) * amount
  pose.leftLowerArm -= beat * 0.4
  pose.rightLowerArm -= beat * 0.4
  pose.leftUpperArmX -= beat * 0.16
  pose.rightUpperArmX += beat * 0.16
  pose.spineZ += beat * 0.045
  pose.headZ -= beat * 0.08
  addKneeBob(pose, hop(progress * Math.PI * 10) * amount * 0.6)
}

function addFloss(pose: ArmPose, progress: number, amount: number): void {
  const swing = -Math.sin(progress * Math.PI * 12) * amount
  pose.leftUpperArm += swing * 0.68
  pose.rightUpperArm += swing * 0.68
  pose.spineZ -= swing * 0.15
  pose.headZ += swing * 0.1
  addKneeBob(pose, hop(progress * Math.PI * 12) * amount * 0.7)
}

function addOrangeJustice(pose: ArmPose, progress: number, amount: number): void {
  const cross = Math.sin(progress * Math.PI * 8) * amount
  // Meia onda suavizada (x^1.5): mesma fase e pausa do max(0, sin), sem a quina no zero.
  const lift = Math.max(0, Math.sin(progress * Math.PI * 4 - 0.65)) ** 1.5 * amount
  const bounce = (0.5 + Math.sin(progress * Math.PI * 8) * 0.5) * amount
  pose.leftUpperArm += cross * 0.52 + lift * 0.58
  pose.rightUpperArm += cross * 0.52 - lift * 0.58
  pose.leftLowerArm -= cross * 0.38
  pose.rightLowerArm -= cross * 0.38
  pose.leftHandZ -= cross * 0.16
  pose.rightHandZ -= cross * 0.16
  pose.spineZ -= cross * 0.11
  pose.leftUpperLegX -= bounce * 0.18
  pose.rightUpperLegX -= bounce * 0.18
  pose.leftLowerLegX += bounce * 0.26
  pose.rightLowerLegX += bounce * 0.26
  pose.hipsY -= bounce * 0.065
}

function addGroove(pose: ArmPose, progress: number, amount: number): void {
  const beat = Math.sin(progress * Math.PI * 8) * amount
  pose.spineZ += beat * 0.09
  pose.headZ -= beat * 0.07
  pose.leftLowerArm -= beat * 0.3
  pose.rightLowerArm -= beat * 0.3
  addKneeBob(pose, hop(progress * Math.PI * 8) * amount)
}

const DAB_PUMP: Keyframes = [
  [0.36, 0],
  [0.46, 1],
  [0.56, 0],
  [0.66, 1],
  [0.76, 0],
]

function addDab(pose: ArmPose, progress: number, amount: number): void {
  const pump = sampleKeys(DAB_PUMP, progress)
  pose.rightUpperArm -= pump * 0.16
  pose.leftUpperArm += pump * 0.1
  pose.headX += pump * 0.08
  pose.spineZ += pump * 0.05
  addKneeBob(pose, (0.4 + pump * 0.6) * amount)
}

// Hinge angle of the left forearm: 1 up, -1 down. Held between moves, so it reads as a machine.
const ROBOT_HINGE: Keyframes = [
  [0.18, 0],
  [0.27, 1],
  [0.32, 1],
  [0.47, -1],
  [0.52, -1],
  [0.67, 1],
  [0.71, 1],
  [0.82, 0],
]

function addRobot(pose: ArmPose, progress: number): void {
  const hinge = sampleKeys(ROBOT_HINGE, progress)
  pose.leftLowerArm += hinge * 1.4
  pose.rightLowerArm += hinge * 1.4
  pose.headY += hinge * 0.32
  pose.spineZ -= hinge * 0.07
}

function addDisco(pose: ArmPose, progress: number, amount: number): void {
  const point = Math.sin(progress * Math.PI * 6) * amount
  pose.rightUpperArm += point * 1.3
  pose.spineZ += point * 0.09
  pose.headY += point * 0.14
  pose.headX += point * 0.1
  addKneeBob(pose, hop(progress * Math.PI * 6) * amount)
}

function addAirGuitar(pose: ArmPose, progress: number, amount: number): void {
  const strum = Math.sin(progress * Math.PI * 16) * amount
  pose.rightLowerArm += strum * 0.22
  pose.rightHandZ += strum * 0.2
  pose.leftLowerArm += Math.sin(progress * Math.PI * 4) * 0.12 * amount
  pose.headX += hop(progress * Math.PI * 8) * 0.2 * amount
  addKneeBob(pose, hop(progress * Math.PI * 8) * amount * 0.8)
}

export const DANCE_MOVES: Record<DanceName, Performance> = {
  'six-seven': addSixSeven,
  floss: addFloss,
  'orange-justice': addOrangeJustice,
  groove: addGroove,
  dab: addDab,
  robot: addRobot,
  disco: addDisco,
  'air-guitar': addAirGuitar,
}
