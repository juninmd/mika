/** Snacks: she eats, drinks and shares. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const ramenDip = arms(
  [-0.64, 0.63, 0.97, 0.6, 1.85, -0.6, -0.91, -0.57, -0.28],
  [-0.44, 0.27, -1.01, -0.75, 0.18, -1.77, -0.4, -0.04, 0.12],
  { rightGrip: 0.7, leftGrip: 0.1, headX: 0.12, spineZ: -0.05 },
)
const ramenSlurp = arms(
  [-0.45, 0.35, 0.72, 0.65, 2.15, -0.63, -0.9, -0.55, 0.11],
  [-0.55, 0.23, -0.98, -0.71, 0.29, -1.91, -0.37, -0.14, 0.31],
  { rightGrip: 0.7, leftGrip: 0.1, headX: 0.1, chestX: 0.04, spineZ: -0.05 },
)
const iceCreamShow = arms(
  [-0.52, 0.17, 1.07, -0.26, 1.48, 0.34, -0.57, -0.3, 0.16],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.85, headZ: -0.08, spineZ: -0.07 },
)
const iceCreamLick = arms(
  [-0.18, 0.31, 0.88, 0.08, 2.44, 0, -0.9, -0.55, -0.09],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { leftGrip: 0.35, rightGrip: 0.85, headX: 0.06, headZ: -0.05, spineZ: -0.06 },
)
const popcornHold = arms(
  [-0.02, 0.36, 1.09, 0.28, 1.71, -0.16, -0.44, 0.06, -0.07],
  [-0.18, -0.04, -1.13, 0.22, -1.71, -0.24, -0.49, -0.05, 0.06],
  { rightGrip: 0.35, leftGrip: 0.35, headX: 0.1, spineZ: -0.05 },
)
const popcornToss = arms(
  [-0.45, 0.54, 1.04, 0.48, 1.62, -0.52, -0.71, -0.24, -0.12],
  [-0.7, -0.06, -1.14, 0.1, -1.62, -0.38, -0.74, 0.25, 0.1],
  { rightGrip: 0.35, leftGrip: 0.35, headX: -0.12, chestX: -0.05, spineZ: -0.05 },
)
const birthdayCakeHold = arms(
  [-0.54, -0.33, 1.14, -0.61, 0.04, 1.5, -0.37, 0.21, -0.05],
  [-0.58, 0.38, -1.12, -0.54, -0.02, -1.5, -0.36, -0.22, 0.05],
  { rightGrip: 0.05, leftGrip: 0.05, headZ: -0.08, spineZ: -0.05 },
)
const birthdayCakeBlow = arms(
  [-0.49, -0.23, 1.04, -0.72, 0.05, 1.79, -0.41, 0.31, -0.23],
  [-0.53, 0.29, -1.03, -0.62, 0.03, -1.79, -0.34, -0.31, 0.23],
  { rightGrip: 0.05, leftGrip: 0.05, headX: 0.16, chestX: 0.1, spineZ: -0.04 },
)
const hotCocoaHold = arms(
  [-0.2, 0.27, 1.12, 0.05, 1.92, 0.13, -0.57, -0.15, -0.08],
  [-0.11, -0.44, -1.09, 0.05, -1.92, 0.05, -0.51, 0.15, 0.08],
  { rightGrip: 0.4, leftGrip: 0.4, headZ: -0.1, leftShoulder: 0.05, rightShoulder: 0.05, spineZ: -0.05 },
)
const hotCocoaSip = arms(
  [-0.34, 0.47, 0.83, 0.28, 2.5, -0.21, -0.89, -0.55, -0.71],
  [-0.25, -0.55, -0.79, 0.26, -2.52, 0.27, -0.81, 0.55, 0.72],
  { rightGrip: 0.4, leftGrip: 0.4, headX: -0.04, leftShoulder: 0.05, rightShoulder: 0.05, spineZ: -0.05 },
)
const bobaShake = arms(
  [-0.48, 0.32, 0.98, 0.01, 1.6, -0.1, -0.7, -0.39, 0.13],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.6, headZ: -0.08, spineZ: -0.07 },
)
const bobaSip = arms(
  [-0.11, 0.34, 0.83, 0.06, 2.34, -0.04, -0.87, -0.49, 0.03],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { leftGrip: 0.35, rightGrip: 0.6, headX: 0.06, spineZ: -0.06 },
)
const watermelonShow = arms(
  [-0.26, 0.27, 1.16, 0.08, 1.63, 0.02, -0.59, 0.05, -0.03],
  [-0.31, -0.18, -1.12, 0.06, -1.64, -0.2, -0.65, -0.08, 0.08],
  { rightGrip: 0.45, leftGrip: 0.45, headZ: -0.07, spineZ: -0.05 },
)
const watermelonBite = arms(
  [-0.16, 0.23, 0.85, 0.14, 2.51, -0.09, -0.9, -0.42, -0.6],
  [-0.19, -0.2, -0.82, 0.22, -2.51, 0.1, -0.9, 0.39, 0.62],
  { rightGrip: 0.45, leftGrip: 0.45, headX: 0.07, spineZ: -0.05 },
)
const watermelonSpit = arms(
  [-0.05, 0.39, 0.97, -0.09, 1.61, 0.2, -0.72, 0.18, -0.12],
  [0.03, -0.49, -0.88, 0.18, -1.61, 0.14, -0.74, -0.21, 0.16],
  { rightGrip: 0.45, leftGrip: 0.45, headX: -0.04, chestX: 0.08, spineZ: -0.05 },
)
const pizzaBite = arms(
  [-0.63, -0.32, 0.78, -0.49, -0.13, 2.31, -0.22, 0.19, -0.47],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.35, headX: 0.02, spineZ: -0.05 },
)
const pizzaPull = arms(
  [-0.97, -0.42, 0.94, -0.52, -0.11, 1.23, -0.31, -0.27, 0.08],
  [0.22, -0.84, -0.94, 0.93, -2.81, 1.38, -0.9, 0.42, 0.18],
  { rightGrip: 0.35, leftGrip: 0.15, headX: -0.1, headZ: -0.05, chestX: -0.05, spineZ: -0.06 },
)

function licks(pose: ArmPose, progress: number, amount: number): void {
  const lick = hop(progress * Math.PI * 7) * amount * swell(progress, 0.4, 0.06)
  pose.headX -= lick * 0.09
  pose.rightLowerArm += lick * 0.05
}

/** Shakes the bucket until everything pops. */
function popping(pose: ArmPose, progress: number, amount: number): void {
  const shake = Math.sin(progress * Math.PI * 34) * amount * bell((progress - 0.12) / 0.3)
  pose.rightLowerArmX += shake * 0.05
  pose.leftLowerArmX += shake * 0.05
  kneeBob(pose, hop((progress - 0.44) * Math.PI * 8) * amount * swell(progress, 0.44) * 0.8)
}

const DEEP_BREATH: Keyframes = [
  [0.36, 0],
  [0.45, 1],
  [0.52, 0],
]
function makeWish(pose: ArmPose, progress: number): void {
  const breath = sampleKeys(DEEP_BREATH, progress)
  pose.chestX -= breath * 0.07
  pose.headX -= breath * 0.1
}

function warmSway(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 4
  pose.spineZ += Math.sin(turn) * 0.03 * amount
  pose.headZ -= Math.sin(turn) * 0.03 * amount
}

function shakeCup(pose: ArmPose, progress: number, amount: number): void {
  const shake = Math.sin(progress * Math.PI * 22) * amount * bell((progress - 0.12) / 0.3)
  pose.rightHandZ += shake * 0.16
  pose.rightLowerArm += shake * 0.05
}

const SPIT: Keyframes = [
  [0.55, 0],
  [0.59, -0.5],
  [0.64, 1],
  [0.72, 0],
]
function spitSeeds(pose: ArmPose, progress: number): void {
  const push = sampleKeys(SPIT, progress)
  pose.headX += push * 0.12
  pose.chestX += push * 0.06
}

/** A happy chew once the slice is free. */
function chew(pose: ArmPose, progress: number, amount: number): void {
  const bite = hop(progress * Math.PI * 14) * amount * swell(progress, 0.62, 0.06)
  pose.headX += bite * 0.03
  pose.headZ += Math.sin(progress * Math.PI * 7) * 0.04 * amount * swell(progress, 0.62, 0.06)
}

export const SNACK_EMOTES = {
  // Two mouthfuls: chopsticks in the bowl, noodles up, gone. The chopsticks follow the same keys.
  ramen: {
    seconds: 6.4,
    track: [
      [0.24, ramenDip],
      [0.36, ramenSlurp],
      [0.48, ramenSlurp],
      [0.58, ramenDip],
      [0.6, ramenDip],
      [0.7, ramenSlurp],
    ],
  },
  // Shows the two scoops, then keeps them for herself.
  'ice-cream': {
    seconds: 5,
    track: [
      [0.3, iceCreamShow],
      [0.42, iceCreamLick],
    ],
    life: licks,
  },
  // Shakes the bucket and it all pops at the viewer.
  popcorn: {
    seconds: 4.6,
    track: [
      [0.38, popcornHold],
      [0.48, popcornToss],
    ],
    life: popping,
  },
  // Takes a breath, makes a wish and blows the candles out.
  'birthday-cake': {
    seconds: 5.6,
    track: [
      [0.44, birthdayCakeHold],
      [0.52, birthdayCakeBlow],
      [0.6, birthdayCakeBlow],
      [0.7, birthdayCakeHold],
    ],
    life: makeWish,
  },
  // Both hands round the warm cup.
  'hot-cocoa': {
    seconds: 5.6,
    track: [
      [0.4, hotCocoaHold],
      [0.52, hotCocoaSip],
      [0.68, hotCocoaSip],
      [0.78, hotCocoaHold],
    ],
    life: warmSway,
  },
  // Shakes it, then the pearls go up the straw.
  boba: {
    seconds: 5,
    track: [
      [0.36, bobaShake],
      [0.49, bobaSip],
    ],
    life: shakeCup,
  },
  // Two bites, and the seeds land on the viewer.
  watermelon: {
    seconds: 5.6,
    track: [
      [0.22, watermelonShow],
      [0.34, watermelonBite],
      [0.4, watermelonSpit],
      [0.46, watermelonBite],
      [0.48, watermelonBite],
      [0.58, watermelonSpit],
    ],
    life: spitSeeds,
  },
  // One bite and the cheese will not let go.
  pizza: {
    seconds: 5,
    track: [
      [0.42, pizzaBite],
      [0.58, pizzaPull],
    ],
    life: chew,
  },
} satisfies Record<string, EmoteMove>
