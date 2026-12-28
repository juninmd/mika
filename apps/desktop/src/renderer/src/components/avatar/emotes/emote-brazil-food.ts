/** Brazilian snacks and drinks. Arm angles are solved by IK: keep the nine of an arm together when editing. */
import type { ArmPose } from '../vrm-body-rig'
import { bell, hop, type Keyframes, sampleKeys, swell } from '../vrm-keyframes'
import { arms, type EmoteMove, kneeBob } from './emote-track'

const coxinhaShow = arms(
  [0.08, -0.14, 0.9, 0.87, 2.22, -0.73, -0.2, -0.25, 0.02],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.55, leftGrip: 0.35, headZ: -0.08, spineZ: -0.06 },
)
const coxinhaBite = arms(
  [-0.39, 0.26, 0.76, 1.17, 2.6, -0.54, -0.25, -0.14, 0.19],
  [0.38, -0.4, -0.78, 1.15, -2.66, 1.01, -0.9, 0.6, -0.13],
  { rightGrip: 0.55, leftGrip: 0.2, headX: 0.08, spineZ: -0.05 },
)
const coxinhaChew = arms(
  [0.01, -0.24, 0.76, 1.12, 2.43, -0.73, -0.16, -0.08, 0.14],
  [0.45, -0.21, -1.35, -0.06, -2.75, 0.3, -0.36, -0.6, -0.45],
  { rightGrip: 0.55, leftGrip: 0.15, headZ: 0.1, spineZ: -0.05 },
)
const pastelBite = arms(
  [0.05, 0.17, 0.28, 0.4, 2.66, -0.51, -0.43, -0.4, 0.2],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.45, leftGrip: 0.35, headX: 0.05, spineZ: -0.05 },
)
const pastelHot = arms(
  [0.33, 0.04, 0.42, 0.87, 2.09, -0.85, -0.38, -0.06, 0.01],
  [-0.28, -0.25, -0.89, 0.48, -2.18, 0.58, -0.74, -0.57, -0.16],
  { rightGrip: 0.45, leftGrip: 0.02, headX: -0.08, chestX: -0.03, spineZ: -0.05 },
)
const caneShow = arms(
  [0.36, 0.27, 0.97, -0.52, 2.01, -0.04, -0.54, -0.45, 0.15],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.5, leftGrip: 0.35, headZ: -0.08, spineZ: -0.07 },
)
const caneSip = arms(
  [0.05, 0.55, 0.98, -0.1, 2.43, -0.2, -0.48, -0.43, 0.41],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.5, leftGrip: 0.35, headX: 0.06, spineZ: -0.06 },
)
const caneAah = arms(
  [-0.1, 0.25, 0.68, -0.25, 2.13, -0.51, -0.66, -0.6, 0.09],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.5, leftGrip: 0.35, headX: -0.08, headZ: 0.06, chestX: -0.05, spineZ: -0.05 },
)
const pamonhaHold = arms(
  [-0.67, -0.4, 0.74, -0.36, 0.28, 1.89, -0.33, -0.25, 0.03],
  [-1.26, 0.74, -0.33, 0.22, -0.28, -2.03, -0.3, -0.04, 0.34],
  { rightGrip: 0.35, leftGrip: 0.35, headX: 0.12, spineZ: -0.05 },
)
const pamonhaBite = arms(
  [-1.01, -0.16, 0.81, -0.65, -0.04, 2.23, -0.08, -0.6, 0.6],
  [-1.4, 0.56, -0.68, -0.04, -0.03, -2.23, 0.01, -0.6, -0.65],
  { rightGrip: 0.35, leftGrip: 0.35, headX: 0.08, spineZ: -0.05 },
)
const brigStir = arms(
  [0.09, 0.61, 0.69, 0.17, 1.96, -0.3, -0.1, -0.04, -0.3],
  [-0.03, -0.12, -0.82, 0.33, -1.53, 0.23, -0.04, 0.33, -1],
  { rightGrip: 0.7, leftGrip: 0.8, headX: 0.16, spineZ: -0.05 },
)
const brigEat = arms(
  [-0.2, 0.31, 0.44, -0.13, 2.33, -0.36, -0.38, -0.31, 0.06],
  [-0.03, -0.12, -0.82, 0.33, -1.53, 0.23, -0.04, 0.33, -1],
  { rightGrip: 0.7, leftGrip: 0.8, headX: 0.03, spineZ: -0.05 },
)
const breadHold = arms(
  [-0.9, 0.08, 0.65, -0.3, -0.06, 2.05, -0.04, -0.17, -0.46],
  [-0.9, 0.02, -0.65, -0.49, -0.3, -2.07, -0.34, 0.25, 0.39],
  { rightGrip: 0.45, leftGrip: 0.45, headX: 0.12, spineZ: -0.05 },
)
const breadPull = arms(
  [-0.73, -0.02, 0, -0.73, 0.04, 2.05, -0.23, -0.44, -0.17],
  [-0.9, 0.66, -0.32, -0.83, -0.39, -2.09, 0, 0.6, 0.13],
  { rightGrip: 0.45, leftGrip: 0.45, headX: 0.06, chestX: -0.03, spineZ: -0.05 },
)
const breadBite = arms(
  [0.01, 0.61, 0.45, 0.58, 2.75, -0.52, -0.38, -0.17, -0.31],
  [-0.57, 0.29, -0.33, -0.6, -0.17, -1.85, 0.08, 0.31, -0.2],
  { rightGrip: 0.45, leftGrip: 0.45, headX: 0.04, headZ: -0.06, spineZ: -0.05 },
)
const mateHold = arms(
  [-0.7, -0.53, 0.8, -0.37, 0.65, 1.93, 0.16, 0.07, -0.41],
  [-0.57, 0.63, -0.88, -0.29, -0.25, -1.78, 0.16, 0.15, -0.02],
  { rightGrip: 0.45, leftGrip: 0.35, headX: 0.08, headZ: -0.07, spineZ: -0.05 },
)
const mateSip = arms(
  [-0.18, 0.2, 0.87, 0.13, 2.39, 0.08, -0.9, -0.08, 0.07],
  [0.25, 0.28, -0.93, 0.15, -1.77, -0.2, -0.67, 0.39, 0.12],
  { rightGrip: 0.45, leftGrip: 0.35, headX: 0.08, spineZ: -0.05 },
)
const mateOffer = arms(
  [-0.89, -0.44, 1.32, -0.33, 0.97, 1.17, 0.02, -0.31, -0.5],
  [-1, 0.6, -1.19, -0.35, 0.08, -1.29, 0.13, 0.2, 0.34],
  { rightGrip: 0.45, leftGrip: 0.3, headZ: -0.12, chestX: 0.06, spineZ: -0.05 },
)
const coffeePour = arms(
  [-1.26, -0.6, 0.59, -0.67, 0.37, 2.11, 0.12, -0.6, -0.37],
  [-0.45, -0.15, -0.91, -0.76, -0.08, -1.57, -0.1, 0.4, 0.09],
  { rightGrip: 0.85, leftGrip: 0.4, headX: 0.15, spineZ: -0.05 },
)
const coffeeSip = arms(
  [-0.55, -0.88, 0.54, -0.36, 0.86, 1.54, 0.12, 0.24, 0.07],
  [-0.21, -0.47, -0.83, 0.13, -2.58, 0.19, -0.83, 0.54, 0.4],
  { rightGrip: 0.85, leftGrip: 0.4, headX: -0.02, headZ: 0.05, spineZ: -0.04 },
)
const coffeeAah = arms(
  [-0.55, -0.88, 0.54, -0.36, 0.86, 1.54, 0.12, 0.24, 0.07],
  [0.28, -0.16, -0.85, 0.11, -2.19, 0.33, -0.57, 0.37, 0.26],
  { rightGrip: 0.85, leftGrip: 0.4, headX: -0.04, headZ: -0.1, spineZ: -0.04 },
)

/** Jaw and a happy wiggle while she chews, only inside each `[from, to]`. */
const chewing =
  (...meals: readonly (readonly [number, number])[]) =>
  (pose: ArmPose, progress: number, amount: number): void => {
    for (const [from, to] of meals) {
      const chew = amount * swell(progress, from, 0.03) * (1 - swell(progress, to - 0.03, 0.03))
      pose.headX += hop((progress - from) * Math.PI * 22) * 0.035 * chew
      pose.headZ += Math.sin((progress - from) * Math.PI * 16) * 0.045 * chew
      kneeBob(pose, hop((progress - from) * Math.PI * 16) * 0.55 * chew)
    }
  }

const munch = chewing([0.42, 0.62], [0.72, 0.9])

/** The filling is hot: she fans her mouth and hops from one knee to the other. */
function burnt(pose: ArmPose, progress: number, amount: number): void {
  const heat = amount * bell((progress - 0.36) / 0.36)
  const beat = (progress - 0.36) * Math.PI * 26
  pose.leftHandX += Math.sin(beat) * 0.3 * heat
  pose.leftLowerArmX += Math.sin(beat) * 0.07 * heat
  pose.headX -= heat * 0.05
  kneeBob(pose, hop(beat / 2) * 0.9 * heat)
  lastBites(pose, progress, amount)
}
const lastBites = chewing([0.79, 0.93])

const GULPS: Keyframes = [
  [0.31, 0],
  [0.36, 1],
  [0.45, 1],
  [0.5, 0],
]
function gulp(pose: ArmPose, progress: number, amount: number): void {
  const drinking = sampleKeys(GULPS, progress) + sampleKeys(GULPS, progress - 0.25)
  pose.headX += hop(progress * Math.PI * 24) * 0.03 * drinking * amount
  pose.chestX -= bell((progress - 0.72) / 0.2) * 0.05 * amount
  pose.spineZ += Math.sin(progress * Math.PI * 4) * 0.02 * amount
}

const unwrapAndEat = chewing([0.55, 0.68], [0.77, 0.92])

/** The spoon goes round the pan while it is down. */
function stirPan(pose: ArmPose, progress: number, amount: number): void {
  const stir =
    amount * (swell(progress, 0.1, 0.06) * (1 - swell(progress, 0.27, 0.06)) + bell((progress - 0.56) / 0.12))
  const turn = progress * Math.PI * 24
  pose.rightLowerArmY += Math.sin(turn) * 0.06 * stir
  pose.rightLowerArmX += Math.cos(turn) * 0.05 * stir
  savour(pose, progress, amount)
}
const savour = chewing([0.47, 0.58], [0.78, 0.93])

const pullAndEat = chewing([0.72, 0.94])

/** A slow sway, as slow as the drink. */
function unhurried(pose: ArmPose, progress: number, amount: number): void {
  const turn = progress * Math.PI * 4
  pose.spineZ += Math.sin(turn) * 0.025 * amount
  pose.headZ -= Math.sin(turn) * 0.03 * amount
  pose.chestX -= bell((progress - 0.5) / 0.3) * 0.03 * amount
}

export const BRAZIL_FOOD_EMOTES = {
  // Shows it, bites the tip off, chews with her whole body, and goes back for more.
  coxinha: {
    seconds: 5.6,
    track: [
      [0.24, coxinhaShow],
      [0.34, coxinhaBite],
      [0.38, coxinhaBite],
      [0.47, coxinhaChew],
      [0.56, coxinhaChew],
      [0.66, coxinhaBite],
      [0.7, coxinhaBite],
      [0.79, coxinhaChew],
    ],
    life: munch,
  },
  // Straight from the fryer: the first bite burns her mouth, and she still takes the second.
  pastel: {
    seconds: 5.6,
    track: [
      [0.29, pastelBite],
      [0.32, pastelBite],
      [0.42, pastelHot],
      [0.64, pastelHot],
      [0.75, pastelBite],
    ],
    life: burnt,
  },
  // Two long sips through the straw, and the "aah" of a hot day in between.
  'sugarcane-juice': {
    seconds: 5.6,
    track: [
      [0.22, caneShow],
      [0.31, caneSip],
      [0.46, caneSip],
      [0.53, caneAah],
      [0.55, caneAah],
      [0.6, caneSip],
      [0.69, caneSip],
      [0.77, caneAah],
    ],
    life: gulp,
  },
  // Unties the husk, the leaves fold down, and both hands bring it up.
  pamonha: {
    seconds: 6,
    track: [
      [0.24, pamonhaHold],
      [0.4, pamonhaHold],
      [0.5, pamonhaBite],
      [0.54, pamonhaBite],
      [0.63, pamonhaHold],
      [0.72, pamonhaBite],
      [0.75, pamonhaBite],
      [0.84, pamonhaHold],
    ],
    life: unwrapAndEat,
  },
  // Brigadeiro by the spoonful, out of the pan. The spoon turns on the same keys (`SPOON_LIFT`).
  brigadeiro: {
    seconds: 6,
    track: [
      [0.2, brigStir],
      [0.34, brigStir],
      [0.44, brigEat],
      [0.52, brigEat],
      [0.62, brigStir],
      [0.66, brigStir],
      [0.75, brigEat],
    ],
    life: stirPan,
  },
  // Tears it in two and the cheese stretches until it snaps; then she eats her half.
  'cheese-bread': {
    seconds: 5.2,
    track: [
      [0.24, breadHold],
      [0.5, breadPull],
      [0.55, breadPull],
      [0.69, breadBite],
    ],
    life: pullAndEat,
  },
  // Drinks through the bomba, then passes the gourd on: it is a drink for the whole circle.
  chimarrao: {
    seconds: 6,
    track: [
      [0.22, mateHold],
      [0.33, mateSip],
      [0.55, mateSip],
      [0.68, mateOffer],
    ],
    life: unhurried,
  },
  // Pours it from the enamel pot, takes the first sip and closes her eyes.
  cafezinho: {
    seconds: 6,
    track: [
      [0.2, coffeePour],
      [0.48, coffeePour],
      [0.595, coffeeSip],
      [0.69, coffeeSip],
      [0.77, coffeeAah],
    ],
    life: unhurried,
  },
} satisfies Record<string, EmoteMove>
