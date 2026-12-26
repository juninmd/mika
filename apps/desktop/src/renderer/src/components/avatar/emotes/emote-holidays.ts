/** Christmas, New Year, Easter and Valentine’s. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const santaGiftReach = arms(
  [-0.96, 0.47, 1.44, 0.36, 1.63, 0.22, -0.16, -0.59, 0.58],
  [-0.11, -0.02, -1.32, 0.05, -1.76, 0.06, -0.16, 0.58, 0.06],
  { rightGrip: 0.5, leftGrip: 0.95, headX: 0.14, headY: 0.12, spineZ: -0.05 },
)
const santaGiftShow = arms(
  [-0.76, -0.07, 1.92, -0.37, 1.47, -0.51, -0.5, -0.58, 0.27],
  [0.04, 0.03, -1.18, 0.07, -1.65, 0.06, -0.3, 0.59, 0.01],
  { rightGrip: 0.05, leftGrip: 0.95, headZ: -0.08, spineZ: -0.06 },
)
const santaGiftWind = arms(
  [-1.06, 0.1, 1.56, -0.2, 2.36, -0.41, -0.91, -0.58, -0.64],
  [0.04, 0.02, -1.09, 0.09, -1.63, 0.05, -0.41, 0.59, 0.04],
  { rightGrip: 0.1, leftGrip: 0.95, chestX: -0.05, spineY: -0.1, spineZ: -0.06 },
)
const santaGiftToss = arms(
  [-1.21, 0.72, 1.03, 0.48, 0.8, -0.06, -0.21, -0.49, -0.34],
  [0.13, 0.05, -1.01, 0.11, -1.69, 0.05, -0.51, 0.58, 0.07],
  { rightGrip: 0.05, leftGrip: 0.95, chestX: 0.07, spineY: 0.16, spineZ: -0.05 },
)
const christmasTreePlace = arms(
  [-1.06, 0.45, 1.4, 0.13, 1.51, 0.16, 0.56, 0.06, 0.63],
  [-0.57, 0.41, -1.12, -0.58, 0.13, -0.97, -0.41, 0.04, -0.46],
  { rightGrip: 0.65, leftGrip: 0.08, headX: 0.12, headY: 0.14, spineZ: -0.05 },
)
const christmasTreeAdmire = arms(
  [-0.03, 0.56, 1.2, 0.45, 2.46, -1.39, -0.76, 0.18, -0.14],
  [-0.67, 0.36, -1.05, -0.6, 0.25, -1.29, -0.4, -0.09, -0.15],
  { rightGrip: 0.1, leftGrip: 0.08, headZ: -0.1, spineZ: -0.06 },
)
const fireworksRaise = arms(
  [-0.68, 0.14, 0.8, 0.01, 1.79, -0.08, -0.9, -0.56, -0.02],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.95, headX: -0.05, headY: -0.12, spineZ: -0.06 },
)
const fireworksAwe = arms(
  [-0.53, -0.03, 1.16, 0.25, 2.02, 0.48, -0.2, 0.46, -0.44],
  [-0.51, 0.09, -1.2, 0.2, -2.04, -0.54, -0.22, -0.47, 0.39],
  { rightGrip: 0.45, leftGrip: 0.45, headX: -0.17, chestX: -0.04, spineZ: -0.04 },
)
export const countdownChest = arms(
  [-0.17, 0.12, 1.11, 0.29, 1.61, -0.04, -0.5, 0.12, 0.05],
  [-0.18, -0.09, -1.11, 0.05, -1.61, -0.24, -0.51, -0.12, -0.05],
  { rightGrip: 0.55, leftGrip: 0.55, spineZ: -0.05 },
)
export const countdownUp = arms(
  [-0.65, 0.8, 0.23, 0.77, 2.36, -1.33, -0.9, -0.56, -0.64],
  [-0.47, -0.8, -0.09, 0.67, -2.38, 1.33, -0.9, 0.55, 0.64],
  { rightGrip: 0.55, leftGrip: 0.55, headX: -0.06, chestX: -0.05, spineZ: -0.05 },
)
const easterEggHold = arms(
  [-0.32, -0.1, 1.22, 0.35, 1.56, 0.18, -0.9, 0.05, 0.09],
  [-0.3, 0.03, -1.22, 0.07, -1.56, -0.39, -0.9, -0.05, -0.09],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.08, spineZ: -0.05 },
)
const easterEggListen = arms(
  [-0.79, 0.03, 1.63, 0.24, 1.71, 0.42, -0.9, -0.19, -0.39],
  [-0.22, -0.07, -0.94, 0.31, -2.13, 0.64, -0.91, 0.45, -0.21],
  { rightGrip: 0.2, leftGrip: 0.2, headZ: -0.2, headY: 0.1, spineZ: -0.05 },
)
const easterEggOpen = arms(
  [-0.48, 0.05, 1.23, -0.04, 1.37, 0.48, -0.9, 0.02, 0.08],
  [-0.38, -0.26, -1.3, 0.33, -1.39, 0.22, -0.91, 0.06, -0.14],
  { rightGrip: 0.2, leftGrip: 0.2, headX: 0.05, chestX: -0.04, spineZ: -0.05 },
)
const eggHuntSearch = arms(
  [-0.87, 0.48, 0.54, -0.24, 2.07, -0.1, -0.35, -0.04, 0.78],
  [0.29, -0.01, -0.98, -0.07, -1.5, 0.13, -0.45, 0.56, -0.18],
  { rightGrip: 0.05, leftGrip: 0.9, headX: 0.06, spineZ: -0.05 },
)
const eggHuntFound = arms(
  [-0.58, 0.3, 0.99, 0.2, 1.55, -0.18, -0.75, -0.42, 0.05],
  [0.31, -0.03, -0.92, -0.04, -1.51, 0.11, -0.57, 0.55, -0.11],
  { rightGrip: 0.55, leftGrip: 0.9, headZ: -0.08, spineZ: -0.06 },
)
const eggHuntKeep = arms(
  [-1.03, 0.62, 1.82, 0.72, 0.93, 0.11, -0.04, -0.5, 0.19],
  [0.38, -0.08, -0.76, 0.16, -1.64, 0.29, -0.8, 0.56, 0.08],
  { rightGrip: 0.5, leftGrip: 0.9, headX: 0.12, headY: 0.18, spineZ: -0.04 },
)
const eggHuntProud = arms(
  [-0.27, -0.4, 0.89, 0.13, 2.21, 0.08, 0.5, 0.37, -0.47],
  [0.46, -0.33, -0.48, 0.27, -1.69, 0.76, -0.91, 0.58, 0.17],
  { rightGrip: 1, leftGrip: 0.9, headZ: -0.09, spineZ: -0.06 },
)
const loveLetterChest = arms(
  [-0.05, 0.37, 1.07, 0.34, 1.96, -0.18, -0.44, 0.06, 0.04],
  [-0.25, -0.02, -1.1, 0.42, -1.96, -0.12, -0.57, -0.07, -0.03],
  { rightGrip: 0.5, leftGrip: 0.5, headX: 0.09, headZ: -0.1, leftShoulder: 0.05, rightShoulder: 0.05, spineZ: -0.05 },
)
const loveLetterGive = arms(
  [-0.79, 0.45, 1.3, 0.18, 1.06, -0.04, -0.64, -0.07, -0.04],
  [-0.92, -0.02, -1.31, 0.33, -1.04, -0.25, -0.52, 0.05, 0.06],
  { rightGrip: 0.5, leftGrip: 0.5, headX: 0.1, headZ: -0.06, chestX: 0.05, spineZ: -0.04 },
)
const chocolateBoxOffer = arms(
  [-0.63, -0.49, 0.93, -0.8, -0.1, 1.48, -0.44, 0.31, 0.07],
  [-0.54, 0.37, -1.27, -0.49, -0.06, -1.21, -0.55, -0.19, -0.19],
  { rightGrip: 0.1, leftGrip: 0.05, headZ: -0.08, spineZ: -0.05 },
)
const chocolateBoxPick = arms(
  [-0.95, -0.04, 1.18, -0.46, 1.01, 1.48, 0.71, -0.56, 0.8],
  [-0.54, 0.28, -1.17, -0.49, -0.03, -1.28, -0.65, -0.25, -0.23],
  { rightGrip: 0.55, leftGrip: 0.05, headX: 0.13, spineZ: -0.05 },
)
const chocolateBoxEat = arms(
  [-0.94, -0.33, 0.92, -0.85, 0.05, 2.4, 0.22, -0.48, -0.11],
  [-0.57, 0.36, -1.08, -0.48, -0.01, -1.24, -0.65, -0.13, -0.29],
  { rightGrip: 0.6, leftGrip: 0.05, headX: 0.03, spineZ: -0.05 },
)
const chocolateBoxYum = arms(
  [-1.21, -0.39, 0.79, -1.17, 0.2, 2.62, 0.71, -0.11, -0.44],
  [-0.58, 0.39, -1.06, -0.47, -0.03, -1.23, -0.66, -0.09, -0.29],
  { rightGrip: 0.1, leftGrip: 0.05, headZ: 0.16, headX: -0.03, spineZ: -0.05 },
)

/** Rummages in the sack: the shoulder works while the hand is out of sight. */
function rummage(pose: ArmPose, progress: number, amount: number): void {
  const dig = amount * bell((progress - 0.1) / 0.2)
  pose.rightLowerArm += Math.sin(progress * Math.PI * 34) * 0.06 * dig
  pose.rightUpperArmX += Math.sin(progress * Math.PI * 34 + 1) * 0.03 * dig
  pose.spineZ += Math.sin(progress * Math.PI * 17) * 0.02 * dig
}

/** Holds still for the star, then sways with the lights. */
function swayAtTree(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin(progress * Math.PI * 7) * amount * swell(progress, 0.5)
  pose.spineZ += sway * 0.05
  pose.headZ -= sway * 0.06
}

/** The rocket kicks as it leaves; afterwards she follows the shells from side to side. */
function watchSky(pose: ArmPose, progress: number, amount: number): void {
  pose.rightLowerArm += amount * bell((progress - 0.33) / 0.09) * 0.14
  const watch = amount * swell(progress, 0.46)
  pose.headY += Math.sin(progress * Math.PI * 6) * 0.16 * watch
  kneeBob(pose, hop(progress * Math.PI * 8) * watch * 0.6)
}

const NUMBERS: Keyframes = [
  [0.07, 0],
  [0.11, 1],
  [0.17, 0],
  [0.22, 0],
  [0.26, 1],
  [0.32, 0],
  [0.37, 0],
  [0.41, 1],
  [0.47, 0],
]
/** A nod on every number, then she jumps the year in. */
function countIn(pose: ArmPose, progress: number, amount: number): void {
  const beat = sampleKeys(NUMBERS, progress) * amount
  pose.headX += beat * 0.12
  kneeBob(pose, beat * 0.9 + hop((progress - 0.58) * Math.PI * 9) * amount * swell(progress, 0.58, 0.08))
}

/** Shakes the egg by her ear before it gives way. */
function shakeEgg(pose: ArmPose, progress: number, amount: number): void {
  const shake = Math.sin(progress * Math.PI * 38) * amount * bell((progress - 0.28) / 0.22)
  pose.rightLowerArm += shake * 0.045
  pose.leftLowerArm += shake * 0.045
  pose.headX -= amount * bell((progress - 0.5) / 0.2) * 0.1
}

const SEARCH: Keyframes = [
  [0.08, 0],
  [0.17, 1],
  [0.22, 1],
  [0.32, -1],
  [0.36, -1],
  [0.44, 0],
]
/** Looks left, looks right, there it is. */
function searchAround(pose: ArmPose, progress: number, amount: number): void {
  const look = sampleKeys(SEARCH, progress) * amount
  pose.headY += look * 0.3
  pose.spineY += look * 0.13
  kneeBob(pose, hop((progress - 0.8) * Math.PI * 9) * amount * swell(progress, 0.8, 0.06))
}

function swoon(pose: ArmPose, progress: number, amount: number): void {
  const sway = Math.sin(progress * Math.PI * 5) * amount
  pose.spineZ += sway * 0.05
  pose.headZ += sway * 0.05
  const shy = amount * bell((progress - 0.12) / 0.34)
  pose.leftShoulder += shy * 0.05
  pose.rightShoulder += shy * 0.05
}

function savour(pose: ArmPose, progress: number, amount: number): void {
  const chew = amount * bell((progress - 0.52) / 0.3)
  pose.headX += Math.sin(progress * Math.PI * 30) * 0.018 * chew
  pose.spineZ += Math.sin(progress * Math.PI * 7) * 0.05 * amount * swell(progress, 0.62)
}

export const HOLIDAY_EMOTES = {
  // Digs in the sack, shows the present and throws it to the viewer.
  'santa-gift': {
    seconds: 5.6,
    track: [
      [0.27, santaGiftReach],
      [0.38, santaGiftShow],
      [0.44, santaGiftShow],
      [0.52, santaGiftWind],
      [0.53, santaGiftWind],
      [0.62, santaGiftToss],
    ],
    life: rummage,
  },
  // Sets the star on a small fir and the lights come on.
  'christmas-tree': {
    seconds: 6,
    track: [
      [0.43, christmasTreePlace],
      [0.56, christmasTreeAdmire],
    ],
    life: swayAtTree,
  },
  // Sends a rocket up and watches the sky open.
  fireworks: {
    seconds: 6.6,
    track: [
      [0.36, fireworksRaise],
      [0.47, fireworksAwe],
    ],
    life: watchSky,
  },
  // Three, two, one, and the new year goes over her head.
  countdown: {
    seconds: 6.6,
    track: [
      [0.47, countdownChest],
      [0.57, countdownUp],
    ],
    life: countIn,
  },
  // Listens to the chocolate egg and it opens.
  'easter-egg': {
    seconds: 5.6,
    track: [
      [0.18, easterEggHold],
      [0.29, easterEggListen],
      [0.4, easterEggListen],
      [0.5, easterEggOpen],
    ],
    life: shakeEgg,
  },
  // Searches the horizon, finds an egg and keeps it.
  'egg-hunt': {
    seconds: 6.6,
    track: [
      [0.37, eggHuntSearch],
      [0.47, eggHuntFound],
      [0.57, eggHuntFound],
      [0.69, eggHuntKeep],
      [0.71, eggHuntKeep],
      [0.82, eggHuntProud],
    ],
    life: searchAround,
  },
  // Holds the letter to her heart, then hands it over.
  'love-letter': {
    seconds: 5.6,
    track: [
      [0.36, loveLetterChest],
      [0.49, loveLetterGive],
    ],
    life: swoon,
  },
  // Opens the box, picks one, and it is as good as it looks.
  'chocolate-box': {
    seconds: 6,
    track: [
      [0.24, chocolateBoxOffer],
      [0.35, chocolateBoxPick],
      [0.37, chocolateBoxPick],
      [0.49, chocolateBoxEat],
      [0.55, chocolateBoxEat],
      [0.66, chocolateBoxYum],
    ],
    life: savour,
  },
} satisfies Record<string, EmoteMove>
