/** Play: toys, games and cheering. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const gamingMain = arms(
  [-0.13, 0.39, 1.16, 0, 1.61, 0.12, -0.34, 0.08, -0.17],
  [-0.2, -0.23, -1.18, 0.24, -1.61, -0.05, -0.34, -0.08, 0.17],
  { rightGrip: 0.55, leftGrip: 0.55, headX: 0.13, chestX: 0.06, spineZ: -0.04 },
)
const gamingWin = arms(
  [-1.18, 0.95, 0.04, -0.32, 1.02, -0.11, -0.34, -0.27, -0.16],
  [-0.25, 0, -0.99, 0.21, -1.85, -0.24, -0.66, 0.01, 0.18],
  { rightGrip: 1, leftGrip: 0.6, headX: -0.1, chestX: -0.06, spineZ: -0.05 },
)
const basketballSpin = arms(
  [-0.89, -0.2, 0.76, -1.11, -0.24, 1.83, -0.39, 0.23, -0.18],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.12, headX: -0.1, headY: -0.12, spineZ: -0.07 },
)
const basketballWind = arms(
  [-1.16, -0.42, 0, -1.67, 0.41, 2.33, 0.89, -0.3, -0.88],
  [-0.51, -0.68, -0.86, 0.01, -1.28, 0.01, 0.65, 0.38, -0.03],
  { rightGrip: 0.12, leftGrip: 0.2, chestX: -0.05, spineY: -0.1, spineZ: -0.07 },
)
const basketballPass = arms(
  [-1.66, -0.28, 1.23, -1.7, 2.35, 2.89, 0.52, -0.28, -0.72],
  [0.34, 0.18, -0.98, 0.09, -1.76, -0.11, -0.59, 0.42, 0.08],
  { leftGrip: 0.35, rightGrip: 0.05, chestX: 0.07, spineY: 0.18, spineZ: -0.05 },
)
const yoYoMain = arms(
  [-0.69, 0.01, 0.85, 0.06, 1.53, 0.24, 0.76, -0.11, 0.34],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.3, headX: 0.1, spineZ: -0.07 },
)
const paperPlaneAim = arms(
  [-0.44, 0.37, 0.72, 0.02, 1.99, -0.29, -0.7, -0.55, -0.28],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { leftGrip: 0.35, rightGrip: 0.75, headZ: -0.06, spineZ: -0.07 },
)
const paperPlaneWind = arms(
  [-0.39, -0.07, 0.34, -0.14, 2.43, -0.59, -0.9, -0.34, -0.29],
  [0.25, 0.24, -0.85, 0.18, -1.77, -0.2, -0.78, 0.35, 0.19],
  { leftGrip: 0.35, rightGrip: 0.75, chestX: -0.04, spineY: -0.12, spineZ: -0.08 },
)
const paperPlaneMain = arms(
  [-0.44, 1.1, 0.42, -0.12, 0.81, -0.08, -0.9, -0.4, -0.09],
  [0.24, 0.22, -0.81, 0.2, -1.77, -0.21, -0.83, 0.32, 0.23],
  { leftGrip: 0.35, rightGrip: 0.1, chestX: 0.05, spineY: 0.14, spineZ: -0.06 },
)
const cupidRaise = arms(
  [-0.48, 0.45, 1.26, 0.42, 1.93, -0.16, -0.24, -0.55, 0.11],
  [-0.85, -0.31, -1.23, 0.01, -1.11, -0.11, -0.31, 0.52, 0.72],
  { rightGrip: 0.85, leftGrip: 0.9, spineZ: -0.05 },
)
const cupidDraw = arms(
  [-0.63, 0.43, 0.52, 0.51, 2.23, -0.13, -0.82, -0.43, -0.1],
  [-0.89, -0.51, -1.02, -0.11, -1.02, -0.16, -0.55, 0.55, 0.74],
  { rightGrip: 0.85, leftGrip: 0.9, headZ: -0.1, spineY: -0.1, spineZ: -0.05 },
)
const cupidLoose = arms(
  [-0.74, -0.22, 0.18, 0.27, 2.36, -0.22, -0.49, -0.29, -0.15],
  [-0.89, -0.53, -0.98, -0.09, -1.02, -0.18, -0.62, 0.53, 0.77],
  { rightGrip: 0.1, leftGrip: 0.9, headZ: -0.13, spineY: -0.06, spineZ: -0.05 },
)
const magicCubeMain = arms(
  [-0.32, 0.05, 1.15, 0.18, 1.71, 0.3, -0.55, 0.1, -0.01],
  [-0.23, -0.24, -1.16, 0.12, -1.71, -0.15, -0.52, -0.09, 0],
  { rightGrip: 0.3, leftGrip: 0.3, headX: 0.14, spineZ: -0.05 },
)
const magicCubeShow = arms(
  [-1.02, -0.51, 1.27, -0.58, 0.47, 1.25, -0.91, 0, -0.39],
  [0.39, 0.07, -0.87, 0.05, -1.76, -0.13, -0.76, 0.34, 0.19],
  { leftGrip: 0.35, rightGrip: 0.1, headZ: -0.1, headX: -0.02, spineZ: -0.07 },
)
const pomPomsChest = arms(
  [-0.08, 0.17, 1, 0.31, 2.03, -0.15, -0.72, 0.43, 0.29],
  [-0.17, -0.03, -1.01, 0.45, -2.03, 0.12, -0.73, -0.43, -0.29],
  { rightGrip: 0.9, leftGrip: 0.9, spineZ: -0.04 },
)
export const pomPomsUp = arms(
  [-1.11, 0.68, -0.09, 0.06, 0.9, -0.4, -0.46, -0.33, -0.18],
  [-1.26, -0.67, 0.03, 0.07, -0.93, 0.26, -0.43, 0.33, 0.21],
  { rightGrip: 0.9, leftGrip: 0.9, headX: -0.08, spineZ: -0.04 },
)
const ggSignChest = arms(
  [-0.01, 0.12, 1.03, 0.01, 1.67, 0.06, -0.53, 0.46, 0.05],
  [-0.15, 0.09, -1.02, 0.08, -1.68, -0.26, -0.56, -0.47, -0.03],
  { rightGrip: 0.55, leftGrip: 0.55, spineZ: -0.05 },
)
const ggSignUp = arms(
  [-1.08, 0.73, 0.29, -0.21, 1.44, -0.17, -0.9, -0.21, -0.31],
  [-1.16, -0.7, -0.31, -0.33, -1.44, -0.05, -0.9, 0.19, 0.33],
  { rightGrip: 0.55, leftGrip: 0.55, headX: -0.06, chestX: -0.05, spineZ: -0.05 },
)

/** Leans with every curve of the race, thumbs never still, and jumps when she wins. */
function mash(pose: ArmPose, progress: number, amount: number): void {
  const race = amount * (1 - swell(progress, 0.5, 0.08))
  const curve = Math.sin(progress * Math.PI * 9) * race * swell(progress, 0.24)
  pose.spineZ += curve * 0.07
  pose.headZ += curve * 0.08
  pose.rightHandZ += Math.sin(progress * Math.PI * 46) * 0.035 * race
  pose.leftHandZ += Math.sin(progress * Math.PI * 38 + 1) * 0.035 * race
  kneeBob(pose, hop((progress - 0.6) * Math.PI * 9) * amount * swell(progress, 0.6, 0.08))
}

const TOSS: Keyframes = [
  [0.16, 0],
  [0.21, 1],
  [0.28, -0.4],
  [0.36, 0],
  [0.41, 1],
  [0.47, 0],
]
/** The wrist sends it down and calls it back; the big circle comes from the whole forearm. */
function flickYoyo(pose: ArmPose, progress: number, amount: number): void {
  const toss = sampleKeys(TOSS, progress)
  pose.rightLowerArm += toss * 0.16
  pose.rightHandZ += toss * 0.22
  const turn = swell(progress, 0.55, 0.2) * Math.PI * 4
  const around = amount * bell((progress - 0.52) / 0.28)
  pose.rightLowerArm += Math.cos(turn) * 0.12 * around
  pose.rightLowerArmY += Math.sin(turn) * 0.12 * around
  pose.headX += toss * 0.05
}

function takeAim(pose: ArmPose, progress: number, amount: number): void {
  const aim = Math.sin(progress * Math.PI * 14) * amount * bell((progress - 0.14) / 0.24)
  pose.rightLowerArmY += aim * 0.07
}

/** Holding a drawn bow is work: a fine tremor until it is loosed. */
function strain(pose: ArmPose, progress: number, amount: number): void {
  const held = amount * bell((progress - 0.38) / 0.14)
  pose.rightLowerArm += Math.sin(progress * Math.PI * 60) * 0.008 * held
  pose.leftLowerArm += Math.sin(progress * Math.PI * 52 + 1) * 0.008 * held
}

function twistCube(pose: ArmPose, progress: number, amount: number): void {
  const work = amount * bell((progress - 0.1) / 0.54)
  pose.rightHandX += Math.sin(progress * Math.PI * 32) * 0.12 * work
  pose.leftHandX -= Math.sin(progress * Math.PI * 32 + 0.8) * 0.12 * work
  pose.rightLowerArmX += Math.sin(progress * Math.PI * 16) * 0.05 * work
}

function cheerleader(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 10
  pose.rightHandZ += Math.sin(beat * 3) * 0.1 * amount
  pose.leftHandZ += Math.sin(beat * 3) * 0.1 * amount
  pose.spineZ += Math.sin(beat) * 0.06 * amount
  pose.headZ -= Math.sin(beat) * 0.05 * amount
  kneeBob(pose, hop(beat) * amount)
}

function bounceSign(pose: ArmPose, progress: number, amount: number): void {
  const beat = progress * Math.PI * 8
  pose.spineZ += Math.sin(beat) * 0.035 * amount
  kneeBob(pose, hop(beat) * amount * swell(progress, 0.3) * 0.9)
}

export const PLAY_EMOTES = {
  // A tense final lap on the gamepad, then the fist goes up.
  gaming: {
    seconds: 5.8,
    track: [
      [0.52, gamingMain],
      [0.63, gamingWin],
    ],
    life: mash,
  },
  // Spins the ball on her fingertips and passes it straight at the glass.
  basketball: {
    seconds: 4.8,
    track: [
      [0.38, basketballSpin],
      [0.48, basketballWind],
      [0.5, basketballWind],
      [0.61, basketballPass],
    ],
  },
  // Down, asleep, back; then twice around the world.
  'yo-yo': { seconds: 6, track: [[0, yoYoMain]], life: flickYoyo },
  // Lines it up, throws, and it loops on its way to the viewer.
  'paper-plane': {
    seconds: 4.8,
    track: [
      [0.34, paperPlaneAim],
      [0.44, paperPlaneWind],
      [0.46, paperPlaneWind],
      [0.57, paperPlaneMain],
    ],
    life: takeAim,
  },
  // Draws the bow and looses a heart.
  cupid: {
    seconds: 4.8,
    track: [
      [0.26, cupidRaise],
      [0.42, cupidDraw],
      [0.5, cupidDraw],
      [0.57, cupidLoose],
    ],
    life: strain,
  },
  // Solves the cube and shows it off on her palm.
  'magic-cube': {
    seconds: 5.8,
    track: [
      [0.58, magicCubeMain],
      [0.7, magicCubeShow],
    ],
    life: twistCube,
  },
  'pom-poms': {
    seconds: 5.4,
    track: [
      [0.24, pomPomsChest],
      [0.34, pomPomsUp],
      [0.38, pomPomsUp],
      [0.48, pomPomsChest],
      [0.5, pomPomsChest],
      [0.6, pomPomsUp],
    ],
    life: cheerleader,
  },
  // Shows the sign, then lifts it over her head.
  'gg-sign': {
    seconds: 5,
    track: [
      [0.32, ggSignChest],
      [0.46, ggSignUp],
    ],
    life: bounceSign,
  },
} satisfies Record<string, EmoteMove>
