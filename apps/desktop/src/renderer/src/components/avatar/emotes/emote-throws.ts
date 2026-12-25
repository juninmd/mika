/** Throws and hits: what leaves her hand ends up on the viewer's screen. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const snowballPack = arms(
  [-0.38, 0.13, 1.19, 0.51, 1.66, -0.15, -0.55, -0.04, -0.18],
  [-0.33, -0.26, -1.2, -0.04, -1.66, -0.25, -0.57, 0.05, 0.17],
  { rightGrip: 0.45, leftGrip: 0.45, headX: 0.12, chestX: 0.05, spineZ: -0.06 },
)
const snowballWind = arms(
  [-0.7, 0.01, -0.07, -0.03, 1.6, -0.97, 0.02, 0.01, -0.37],
  [-0.74, -0.81, -0.99, 0.1, -0.95, 0.15, 0.57, 0.24, -0.13],
  { rightGrip: 0.6, leftGrip: 0.15, chestX: -0.08, spineY: -0.3, spineZ: -0.12, headX: -0.02 },
)
const snowballMain = arms(
  [-0.49, 1.11, 0.53, 0.17, 0.78, -0.32, 0.13, -0.25, 0.53],
  [0.51, -0.18, -1, 0.18, -1.63, 0.28, -0.54, 0.24, 0.11],
  { rightGrip: 0.05, leftGrip: 0.3, chestX: 0.1, spineY: 0.28, spineZ: -0.05, headX: 0.02 },
)

const pieShow = arms(
  [-0.66, -0.47, 0.79, -1.11, -0.2, 1.8, -0.31, 0.26, -0.52],
  [-0.26, 0.04, -1.16, 0.21, -1.68, -0.18, -0.9, 0.04, -0.56],
  { rightGrip: 0.05, leftGrip: 0.3, headZ: -0.1, spineZ: -0.08 },
)
const pieWind = arms(
  [-0.71, -0.6, 0.29, -1.6, -0.43, 2.05, -0.26, -0.16, -0.63],
  [-0.62, -0.24, -0.97, 0.13, -1.36, -0.13, 0.4, 0.12, 0.06],
  { rightGrip: 0.05, leftGrip: 0.2, chestX: -0.06, spineY: -0.25, spineZ: -0.1, headZ: -0.04 },
)
const pieMain = arms(
  [-0.45, 1.21, 0.31, -0.97, 0.57, 0.54, 0.9, -0.39, -1.06],
  [0.07, 0.48, -0.84, 0.57, -1.74, -0.03, -0.62, 0.24, 0.18],
  { rightGrip: 0, leftGrip: 0.3, chestX: 0.12, spineY: 0.25, spineZ: -0.05, headX: 0.02 },
)

const waterBalloonHold = arms(
  [-0.67, -0.49, 0.93, -0.72, -0.02, 1.36, -0.57, 0.01, 0.09],
  [0.18, 0.09, -1.05, 0.05, -1.57, -0.04, -0.5, 0.32, -0.02],
  { rightGrip: 0.25, leftGrip: 0.3, headX: 0.06, headZ: -0.08, spineZ: -0.06 },
)
const waterBalloonWind = arms(
  [-0.04, -0.6, 0.64, -0.41, -0.31, 0.61, -0.43, -0.1, -0.25],
  [-0.52, -0.68, -0.91, 0.04, -1.19, 0.13, 0.68, 0.26, -0.05],
  { rightGrip: 0.3, leftGrip: 0.15, chestX: 0.1, spineY: -0.3, spineZ: -0.1, headX: -0.04 },
)
const waterBalloonMain = arms(
  [-1.82, -0.41, 1.29, -0.72, -0.09, 0.65, -0.44, 0.11, -0.12],
  [0.75, -0.15, -1.15, -0.27, -1.85, 0.14, -0.36, 0.37, -0.01],
  { rightGrip: 0.05, leftGrip: 0.3, chestX: -0.05, spineY: 0.2, spineZ: -0.05, headX: -0.06 },
)

const paintSplashHold = arms(
  [-0.2, 0.25, 1.16, 0.04, 1.33, 0.13, -0.4, 0.19, -0.06],
  [-0.2, -0.25, -1.16, -0.02, -1.33, -0.19, -0.39, -0.19, 0.07],
  { rightGrip: 0.5, leftGrip: 0.5, headX: 0.05, spineZ: -0.05 },
)
const paintSplashWind = arms(
  [0.43, -0.16, 0.84, -0.15, 1.57, 0.13, -0.77, 0.31, 0.27],
  [-0.51, -0.57, -1.38, 0.03, -1.13, -0.55, -0.4, -0.22, 0.24],
  { rightGrip: 0.5, leftGrip: 0.5, chestX: 0.05, spineY: -0.35, spineZ: -0.08, headY: 0.1 },
)
const paintSplashMain = arms(
  [-0.38, 1.01, 0.66, -0.37, 1.06, -0.01, -0.84, 0.01, -0.19],
  [-0.9, -0.57, -1.1, -0.46, -1, -0.46, -0.45, 0.04, 0.16],
  { rightGrip: 0.5, leftGrip: 0.5, chestX: -0.04, spineY: 0.1, spineZ: -0.03, headX: -0.03 },
)

const glassPunchGuard = arms(
  [-0.38, 0.28, 1.03, 0.11, 2.16, -0.16, -0.54, 0.15, -0.02],
  [-0.67, -0.47, -1.11, 0.23, -1.77, 0.32, -0.57, -0.2, -0.01],
  { rightGrip: 1, leftGrip: 1, chestX: 0.05, spineZ: -0.02, headX: 0.05 },
)
const glassPunchWind = arms(
  [0.75, -0.49, 1, 0.22, 2.32, -0.28, -0.9, 0.04, 0.3],
  [-0.93, -0.62, -1.19, 0.26, -1.27, 0.29, -0.2, 0.18, 0.19],
  { rightGrip: 1, leftGrip: 1, chestX: 0.03, spineY: -0.35, spineZ: -0.04, headX: 0.04 },
)
const glassPunchMain = arms(
  [1.23, 0.25, -1.54, -0.43, 0.46, -0.07, -0.9, -0.3, 0.03],
  [0.01, -0.09, -0.94, 0.5, -2.32, 0.31, -0.4, -0.39, -0.08],
  { rightGrip: 1, leftGrip: 1, chestX: 0.09, spineY: 0.4, spineZ: -0.02, headX: 0.03 },
)

const energyBlastCharge = arms(
  [-0.38, -0.46, 0.44, -0.61, 0.17, 1.58, -0.14, 0.11, 0.41],
  [-0.74, -0.43, -1.53, 0.51, -1.22, -0.05, 0.31, -0.27, -0.6],
  {
    rightGrip: 0.3,
    leftGrip: 0.3,
    chestX: 0.08,
    spineY: -0.35,
    spineZ: -0.08,
    headX: 0.06,
    headY: 0.05,
    leftUpperLegX: -0.1,
    rightUpperLegX: -0.1,
    leftLowerLegX: 0.18,
    rightLowerLegX: 0.22,
    hipsY: -0.03,
  },
)
const energyBlastMain = arms(
  [-0.87, 1.1, 0.86, -0.27, 0.8, 0.26, 0.91, -0.39, -1.06],
  [-1.24, -0.56, -1.29, 0.55, -0.82, 0.15, 0.9, 0.28, 0.99],
  {
    rightGrip: 0.05,
    leftGrip: 0.05,
    chestX: 0.1,
    spineY: 0,
    spineZ: -0.02,
    headX: 0.04,
    leftUpperLegX: -0.08,
    rightUpperLegX: -0.08,
    leftLowerLegX: 0.14,
    rightLowerLegX: 0.18,
    hipsY: -0.025,
  },
)

const fireballHold = arms(
  [-0.7, -0.37, 0.88, -1.03, -0.15, 1.64, -0.43, 0.18, -0.28],
  [0.22, -0.14, -1.05, -0.04, -1.63, 0.06, -0.52, 0.33, 0.08],
  { rightGrip: 0.2, leftGrip: 0.4, headX: 0.06, headY: -0.1, spineZ: -0.07 },
)
const fireballWind = arms(
  [-1.39, -0.35, -0.23, -1.7, 0.41, 1.85, 0.51, -0.07, -0.66],
  [-0.59, -0.89, -0.79, 0.11, -1.05, 0.22, 0.46, 0.32, -0.08],
  { rightGrip: 0.2, leftGrip: 0.15, chestX: -0.07, spineY: -0.3, spineZ: -0.12 },
)
const fireballMain = arms(
  [-0.71, 1.2, 0.52, -0.79, 0.4, 0.59, 0.9, -0.3, -0.73],
  [0.82, -0.26, -1.11, 0.12, -1.91, 0.61, -0.25, 0.22, 0.02],
  { rightGrip: 0.05, leftGrip: 0.4, chestX: 0.1, spineY: 0.28, spineZ: -0.05 },
)

const cardThrowFan = arms(
  [-0.43, 0.22, 1.17, -0.17, 1.73, -0.17, -0.91, -0.08, 0.72],
  [0.34, 0.07, -0.87, 0.29, -1.93, 0.23, -0.39, 0.06, -0.75],
  { rightGrip: 0.55, leftGrip: 0.4, headZ: -0.1, headY: 0.08, spineZ: -0.08 },
)
const cardThrowWind = arms(
  [-0.88, 0.57, 1.5, 0.26, 1.75, 0.01, -0.81, -0.22, 0.25],
  [0.34, 0.07, -0.86, 0.29, -1.93, 0.23, -0.41, 0.06, -0.76],
  { rightGrip: 0.6, leftGrip: 0.4, chestX: 0.02, spineY: 0.25, spineZ: -0.05 },
)
const cardThrowMain = arms(
  [-0.89, 0.36, 0.93, -0.05, 1.02, -0.01, -0.67, -0.34, -0.1],
  [0.34, 0.07, -0.86, 0.29, -1.93, 0.23, -0.41, 0.06, -0.76],
  { rightGrip: 0.1, leftGrip: 0.4, chestX: 0.04, spineY: -0.05, spineZ: -0.08 },
)

/** Hands turning around the snow while she packs it. */
function pack(pose: ArmPose, progress: number, amount: number): void {
  const turn = Math.sin(progress * Math.PI * 14) * amount * bell(progress / 0.42)
  pose.rightLowerArm += turn * 0.1
  pose.leftLowerArm += turn * 0.1
  pose.rightHandZ += turn * 0.22
  pose.leftHandZ += turn * 0.22
}

function heft(pose: ArmPose, progress: number, amount: number): void {
  pose.rightLowerArm += Math.sin(progress * Math.PI * 12) * amount * bell(progress / 0.42) * 0.12
}

function guard(pose: ArmPose, progress: number, amount: number): void {
  kneeBob(pose, hop(progress * Math.PI * 7) * amount * 0.7)
}

/** She trembles harder as the energy grows, until it leaves. */
function charge(pose: ArmPose, progress: number, amount: number): void {
  const shake = Math.sin(progress * Math.PI * 46) * amount * bell(progress / 0.52)
  pose.rightLowerArm += shake * 0.018
  pose.leftLowerArm -= shake * 0.018
  pose.chestX += shake * 0.006
}

export const THROW_EMOTES = {
  // Packs the snow between her palms, winds up, throws.
  snowball: {
    seconds: 4,
    track: [
      [0.3, snowballPack],
      [0.4, snowballWind],
      [0.44, snowballWind],
      [0.55, snowballMain],
    ],
    life: pack,
  },
  // The classic: shows the pie, then pushes it straight into the lens.
  pie: {
    seconds: 3.8,
    track: [
      [0.3, pieShow],
      [0.4, pieWind],
      [0.43, pieWind],
      [0.56, pieMain],
    ],
  },
  // Feels the weight of it, then lobs it underhand.
  'water-balloon': {
    seconds: 4,
    track: [
      [0.3, waterBalloonHold],
      [0.41, waterBalloonWind],
      [0.44, waterBalloonWind],
      [0.56, waterBalloonMain],
    ],
    life: heft,
  },
  // Swings the bucket back with both hands and empties it on the screen.
  'paint-splash': {
    seconds: 4,
    track: [
      [0.28, paintSplashHold],
      [0.4, paintSplashWind],
      [0.44, paintSplashWind],
      [0.56, paintSplashMain],
    ],
  },
  // Boxer guard, a load of the shoulder, one straight right.
  'glass-punch': {
    seconds: 4,
    track: [
      [0.24, glassPunchGuard],
      [0.33, glassPunchWind],
      [0.34, glassPunchWind],
      [0.51, glassPunchMain],
    ],
    life: guard,
  },
  // Gathers the light at her hip and pushes it out with both palms.
  'energy-blast': {
    seconds: 4.8,
    track: [
      [0.44, energyBlastCharge],
      [0.55, energyBlastMain],
    ],
    life: charge,
  },
  // Lights a flame on her open palm, then hurls it.
  fireball: {
    seconds: 4.2,
    track: [
      [0.32, fireballHold],
      [0.42, fireballWind],
      [0.45, fireballWind],
      [0.56, fireballMain],
    ],
  },
  // Fans the cards beside her face and flicks them from the opposite shoulder.
  'card-throw': {
    seconds: 4,
    track: [
      [0.32, cardThrowFan],
      [0.42, cardThrowWind],
      [0.45, cardThrowWind],
      [0.55, cardThrowMain],
    ],
  },
} satisfies Record<string, EmoteMove>
